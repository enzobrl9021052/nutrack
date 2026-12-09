"""Auth gating & data isolation tests for MacroTrack."""
import os
import uuid
import base64
from datetime import datetime, timezone, timedelta
from pathlib import Path

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

# Load backend .env for MONGO/DB_NAME
load_dotenv(Path("/app/backend/.env"))
load_dotenv(Path("/app/frontend/.env"))

BASE_URL = (os.environ.get("EXPO_PUBLIC_BACKEND_URL")
            or os.environ.get("EXPO_BACKEND_URL")
            or "").rstrip("/")
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]

assert BASE_URL, "BASE_URL missing"

mclient = MongoClient(MONGO_URL)
mdb = mclient[DB_NAME]


def _make_user(prefix="a"):
    uid = f"TEST_user_{prefix}_{uuid.uuid4().hex[:8]}"
    email = f"TEST_{prefix}_{uuid.uuid4().hex[:6]}@example.com"
    token = f"TEST_tok_{uuid.uuid4().hex}"
    mdb.users.insert_one({
        "user_id": uid, "email": email, "name": f"Test {prefix}",
        "picture": None, "created_at": datetime.now(timezone.utc),
    })
    mdb.user_sessions.insert_one({
        "session_token": token, "user_id": uid,
        "created_at": datetime.now(timezone.utc),
        "expires_at": datetime.now(timezone.utc) + timedelta(days=1),
    })
    return uid, email, token


@pytest.fixture(scope="module")
def user_a():
    uid, email, tok = _make_user("A")
    yield {"user_id": uid, "email": email, "token": tok}
    mdb.users.delete_one({"user_id": uid})
    mdb.user_sessions.delete_many({"user_id": uid})
    mdb.meals.delete_many({"user_id": uid})
    mdb.profiles.delete_many({"user_id": uid})


@pytest.fixture(scope="module")
def user_b():
    uid, email, tok = _make_user("B")
    yield {"user_id": uid, "email": email, "token": tok}
    mdb.users.delete_one({"user_id": uid})
    mdb.user_sessions.delete_many({"user_id": uid})
    mdb.meals.delete_many({"user_id": uid})
    mdb.profiles.delete_many({"user_id": uid})


def auth(token):
    return {"Authorization": f"Bearer {token}"}


# --------- Public / unauth endpoint tests ---------
class TestAuthGating:
    def test_root_health(self):
        r = requests.get(f"{BASE_URL}/api/")
        assert r.status_code == 200

    def test_session_missing_field(self):
        r = requests.post(f"{BASE_URL}/api/auth/session", json={})
        assert r.status_code in (400, 422)

    def test_session_empty_id(self):
        r = requests.post(f"{BASE_URL}/api/auth/session", json={"session_id": ""})
        # pydantic accepts empty string; server should still reject via external call -> 401
        assert r.status_code in (400, 401, 422)

    def test_session_invalid_id(self):
        r = requests.post(f"{BASE_URL}/api/auth/session",
                          json={"session_id": "invalid-not-real"})
        assert r.status_code == 401

    @pytest.mark.parametrize("method,path", [
        ("get", "/api/auth/me"),
        ("get", "/api/profile"),
        ("put", "/api/profile"),
        ("get", "/api/summary"),
        ("get", "/api/meals"),
        ("post", "/api/meals"),
        ("get", "/api/calendar?start=2025-01-01&end=2025-01-31"),
        ("post", "/api/photo/analyze"),
    ])
    def test_protected_no_bearer(self, method, path):
        r = requests.request(method, f"{BASE_URL}{path}", json={})
        assert r.status_code == 401, f"{path} => {r.status_code}"

    def test_protected_bad_bearer(self):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers=auth("fake-token-xyz"))
        assert r.status_code == 401


# --------- Authenticated flow ---------
class TestAuthenticatedFlow:
    def test_auth_me(self, user_a):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers=auth(user_a["token"]))
        assert r.status_code == 200
        data = r.json()
        assert data["user"]["user_id"] == user_a["user_id"]
        assert data["user"]["email"] == user_a["email"]

    def test_profile_get(self, user_a):
        r = requests.get(f"{BASE_URL}/api/profile", headers=auth(user_a["token"]))
        assert r.status_code == 200
        j = r.json()
        assert j["profile"]["user_id"] == user_a["user_id"]
        assert "target_kcal" in j["targets"]

    def test_profile_update_and_persist(self, user_a):
        r = requests.put(f"{BASE_URL}/api/profile",
                         headers=auth(user_a["token"]),
                         json={"age": 28, "weight_kg": 72})
        assert r.status_code == 200
        assert r.json()["profile"]["age"] == 28
        r2 = requests.get(f"{BASE_URL}/api/profile", headers=auth(user_a["token"]))
        assert r2.json()["profile"]["age"] == 28
        assert r2.json()["profile"]["weight_kg"] == 72

    def test_create_meal_and_summary(self, user_a):
        r = requests.post(f"{BASE_URL}/api/meals",
                          headers=auth(user_a["token"]),
                          json={"name": "TEST_Oats", "kcal": 350, "protein": 12,
                                "carbs": 60, "fat": 6})
        assert r.status_code == 200
        meal = r.json()
        assert meal["user_id"] == user_a["user_id"]
        meal_id = meal["id"]
        # summary
        s = requests.get(f"{BASE_URL}/api/summary", headers=auth(user_a["token"]))
        assert s.status_code == 200
        assert s.json()["totals"]["kcal"] >= 350
        # list meals
        lm = requests.get(f"{BASE_URL}/api/meals", headers=auth(user_a["token"]))
        assert lm.status_code == 200
        assert any(m["id"] == meal_id for m in lm.json()["meals"])
        # delete
        d = requests.delete(f"{BASE_URL}/api/meals/{meal_id}",
                            headers=auth(user_a["token"]))
        assert d.status_code == 200
        # verify gone
        lm2 = requests.get(f"{BASE_URL}/api/meals", headers=auth(user_a["token"]))
        assert not any(m["id"] == meal_id for m in lm2.json()["meals"])

    def test_calendar(self, user_a):
        r = requests.get(f"{BASE_URL}/api/calendar?start=2025-01-01&end=2030-12-31",
                         headers=auth(user_a["token"]))
        assert r.status_code == 200
        assert "days" in r.json()


# --------- Data isolation ---------
class TestDataIsolation:
    def test_user_b_cannot_see_a_meals(self, user_a, user_b):
        # A creates meal
        r = requests.post(f"{BASE_URL}/api/meals",
                          headers=auth(user_a["token"]),
                          json={"name": "TEST_PrivateA", "kcal": 500})
        assert r.status_code == 200
        meal_id = r.json()["id"]
        # B lists meals - should not include A's
        lm = requests.get(f"{BASE_URL}/api/meals", headers=auth(user_b["token"]))
        assert lm.status_code == 200
        assert not any(m["id"] == meal_id for m in lm.json()["meals"])
        # B tries to delete A's meal
        d = requests.delete(f"{BASE_URL}/api/meals/{meal_id}",
                            headers=auth(user_b["token"]))
        assert d.status_code == 404
        # A can still see it
        lm_a = requests.get(f"{BASE_URL}/api/meals", headers=auth(user_a["token"]))
        assert any(m["id"] == meal_id for m in lm_a.json()["meals"])
        # cleanup
        requests.delete(f"{BASE_URL}/api/meals/{meal_id}",
                        headers=auth(user_a["token"]))


# --------- Indexes ---------
class TestIndexes:
    def test_users_indexes(self):
        idx = mdb.users.index_information()
        keys = [tuple(v["key"]) for v in idx.values()]
        assert (("email", 1),) in keys
        assert (("user_id", 1),) in keys
        # unique flags
        email_idx = next(v for v in idx.values() if v["key"] == [("email", 1)])
        assert email_idx.get("unique") is True

    def test_sessions_indexes(self):
        idx = mdb.user_sessions.index_information()
        keys = [tuple(v["key"]) for v in idx.values()]
        assert (("session_token", 1),) in keys
        # TTL
        exp_idx = next((v for v in idx.values() if v["key"] == [("expires_at", 1)]), None)
        assert exp_idx is not None
        assert exp_idx.get("expireAfterSeconds") == 0


# --------- Logout ---------
class TestLogout:
    def test_logout_invalidates_session(self):
        uid, email, tok = _make_user("Logout")
        try:
            # confirm works
            r = requests.get(f"{BASE_URL}/api/auth/me", headers=auth(tok))
            assert r.status_code == 200
            # logout
            lo = requests.post(f"{BASE_URL}/api/auth/logout", headers=auth(tok))
            assert lo.status_code == 200
            # now token invalid
            r2 = requests.get(f"{BASE_URL}/api/auth/me", headers=auth(tok))
            assert r2.status_code == 401
        finally:
            mdb.users.delete_one({"user_id": uid})
            mdb.user_sessions.delete_many({"user_id": uid})


# --------- Photo analyze (authenticated) ---------
# 1x1 JPEG is too uniform; use a small real-content JPEG from base64
# A small 8x8 JPEG with variation (encoded here)
_TINY_JPEG_B64 = (
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a"
    "HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIy"
    "MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAIAAgDASIA"
    "AhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQA"
    "AAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3"
    "ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWm"
    "p6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEB"
    "AAA/APH6KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK"
    "KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK"
    "KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK"
    "KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK//9k="
)


class TestPhotoAnalyze:
    def test_photo_analyze_authenticated(self, user_a):
        r = requests.post(
            f"{BASE_URL}/api/photo/analyze",
            headers=auth(user_a["token"]),
            json={"image_base64": _TINY_JPEG_B64, "mime_type": "image/jpeg"},
            timeout=60,
        )
        # We accept 200 (success) or 502 (LLM error) — main check is that it's NOT 401
        assert r.status_code != 401
        if r.status_code == 200:
            j = r.json()
            assert "name" in j and "kcal" in j

    def test_photo_analyze_no_auth(self):
        r = requests.post(f"{BASE_URL}/api/photo/analyze",
                          json={"image_base64": _TINY_JPEG_B64})
        assert r.status_code == 401
