"""Tests for DELETE /api/account endpoint (user account deletion)."""
import os
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(Path("/app/backend/.env"))
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]

mclient = MongoClient(MONGO_URL)
mdb = mclient[DB_NAME]


def _seed_user():
    """Create a test user + session + profile + meal. Returns (uid, token)."""
    uid = f"TEST_del_{uuid.uuid4().hex[:8]}"
    email = f"TEST_del_{uuid.uuid4().hex[:6]}@example.com"
    token = f"TEST_tok_{uuid.uuid4().hex}"

    mdb.users.insert_one({
        "user_id": uid, "email": email, "name": "Delete Tester",
        "picture": None, "created_at": datetime.now(timezone.utc),
    })
    mdb.user_sessions.insert_one({
        "session_token": token, "user_id": uid,
        "created_at": datetime.now(timezone.utc),
        "expires_at": datetime.now(timezone.utc) + timedelta(days=1),
    })
    # Second session for the same user (to verify all sessions deleted)
    mdb.user_sessions.insert_one({
        "session_token": f"TEST_tok2_{uuid.uuid4().hex}", "user_id": uid,
        "created_at": datetime.now(timezone.utc),
        "expires_at": datetime.now(timezone.utc) + timedelta(days=1),
    })
    mdb.profiles.insert_one({
        "user_id": uid, "name": "Delete Tester", "sex": "male", "age": 25,
        "height_cm": 180, "weight_kg": 75, "activity_level": "moderate",
        "goal": "maintain", "onboarded": True,
        "updated_at": datetime.now(timezone.utc),
    })
    mdb.meals.insert_one({
        "id": str(uuid.uuid4()), "user_id": uid, "name": "TEST meal",
        "kcal": 500, "protein": 20, "carbs": 50, "fat": 20,
        "date": "2026-01-15", "source": "manual",
        "created_at": datetime.now(timezone.utc),
    })
    return uid, token


def _cleanup(uid: str):
    mdb.users.delete_many({"user_id": uid})
    mdb.user_sessions.delete_many({"user_id": uid})
    mdb.profiles.delete_many({"user_id": uid})
    mdb.meals.delete_many({"user_id": uid})


# ---------------- 401 / unauthorized ----------------

def test_delete_account_no_auth(base_url, api_client):
    r = api_client.delete(f"{base_url}/api/account")
    assert r.status_code == 401, f"Expected 401 without token, got {r.status_code}: {r.text}"


def test_delete_account_invalid_token(base_url, api_client):
    r = api_client.delete(
        f"{base_url}/api/account",
        headers={"Authorization": "Bearer not_a_real_token_xyz"},
    )
    assert r.status_code == 401, f"Expected 401 with bad token, got {r.status_code}"


# ---------------- Happy path ----------------

def test_delete_account_removes_all_data(base_url, api_client):
    uid, token = _seed_user()
    try:
        # Sanity: me works before deletion
        me = api_client.get(f"{base_url}/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert me.status_code == 200, f"Precondition failed: /auth/me {me.status_code}"

        # Delete the account
        r = api_client.delete(
            f"{base_url}/api/account",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert r.status_code == 200, f"Expected 200, got {r.status_code}: {r.text}"
        body = r.json()
        assert body.get("ok") is True

        # DB: user, profile, meals, sessions should all be gone
        assert mdb.users.find_one({"user_id": uid}) is None, "User still present"
        assert mdb.profiles.find_one({"user_id": uid}) is None, "Profile still present"
        assert mdb.meals.count_documents({"user_id": uid}) == 0, "Meals still present"
        assert mdb.user_sessions.count_documents({"user_id": uid}) == 0, "Sessions still present"

        # Same token should now be rejected on /auth/me
        me_after = api_client.get(
            f"{base_url}/api/auth/me",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert me_after.status_code == 401, f"Token still valid after delete: {me_after.status_code}"
    finally:
        _cleanup(uid)


def test_delete_account_is_idempotent_second_call_is_401(base_url, api_client):
    """After deletion the session is gone, so a second DELETE with the same token must 401."""
    uid, token = _seed_user()
    try:
        r1 = api_client.delete(
            f"{base_url}/api/account",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert r1.status_code == 200
        r2 = api_client.delete(
            f"{base_url}/api/account",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert r2.status_code == 401
    finally:
        _cleanup(uid)
