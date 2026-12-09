"""Onboarding + new profile fields ('name', 'onboarded') tests for MacroTrack."""
import os
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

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


def _make_user(prefix="ONB"):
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


def _cleanup(uid):
    mdb.users.delete_one({"user_id": uid})
    mdb.user_sessions.delete_many({"user_id": uid})
    mdb.profiles.delete_many({"user_id": uid})


def auth(token):
    return {"Authorization": f"Bearer {token}"}


# --------- Fresh user profile GET returns new fields ---------
class TestProfileNewFieldsDefault:
    def test_fresh_user_profile_has_name_null_and_onboarded_false(self):
        uid, _, tok = _make_user("Fresh")
        try:
            r = requests.get(f"{BASE_URL}/api/profile", headers=auth(tok))
            assert r.status_code == 200
            profile = r.json()["profile"]
            # New fields must exist
            assert "name" in profile, "profile missing 'name' field"
            assert "onboarded" in profile, "profile missing 'onboarded' field"
            # Defaults
            assert profile["name"] is None, f"expected name=None, got {profile['name']!r}"
            assert profile["onboarded"] is False, f"expected onboarded=False, got {profile['onboarded']!r}"
        finally:
            _cleanup(uid)


# --------- PUT persists name + onboarded=true ---------
class TestProfileNameOnboardedPersistence:
    def test_put_name_and_onboarded_persists(self):
        uid, _, tok = _make_user("Persist")
        try:
            r = requests.put(f"{BASE_URL}/api/profile",
                             headers=auth(tok),
                             json={"name": "Alice", "onboarded": True})
            assert r.status_code == 200
            j = r.json()
            assert j["profile"]["name"] == "Alice"
            assert j["profile"]["onboarded"] is True

            # Verify subsequent GET returns the same
            r2 = requests.get(f"{BASE_URL}/api/profile", headers=auth(tok))
            assert r2.status_code == 200
            p2 = r2.json()["profile"]
            assert p2["name"] == "Alice"
            assert p2["onboarded"] is True
        finally:
            _cleanup(uid)


# --------- Full onboarding payload returns expected targets ---------
class TestOnboardingComputedTargets:
    def test_female_28_165_60_active_lose_targets(self):
        """
        Female, age 28, height 165cm, weight 60kg, active (1.725), lose (-400)
        BMR = 10*60 + 6.25*165 - 5*28 - 161 = 1330.25
        TDEE = 1330.25 * 1.725 = 2294.68
        kcal = 2294.68 - 400 = 1894.68 -> 1895
        protein = 1895*0.30/4 = 142.125 -> 142
        carbs   = 1895*0.40/4 = 189.5   -> 190
        fat     = 1895*0.30/9 = 63.166  -> 63
        """
        uid, _, tok = _make_user("Compute")
        try:
            payload = {
                "name": "Marie",
                "sex": "female",
                "age": 28,
                "height_cm": 165,
                "weight_kg": 60,
                "activity_level": "active",
                "goal": "lose",
                "onboarded": True,
            }
            r = requests.put(f"{BASE_URL}/api/profile",
                             headers=auth(tok), json=payload)
            assert r.status_code == 200, r.text
            body = r.json()
            targets = body["targets"]
            assert targets["target_kcal"] == 1895, f"target_kcal={targets['target_kcal']}"
            assert targets["target_protein"] == 142, f"target_protein={targets['target_protein']}"
            assert targets["target_carbs"] == 190, f"target_carbs={targets['target_carbs']}"
            assert targets["target_fat"] == 63, f"target_fat={targets['target_fat']}"

            # Profile persisted correctly
            profile = body["profile"]
            assert profile["name"] == "Marie"
            assert profile["onboarded"] is True
            assert profile["sex"] == "female"
            assert profile["age"] == 28
            assert profile["height_cm"] == 165
            assert profile["weight_kg"] == 60
            assert profile["activity_level"] == "active"
            assert profile["goal"] == "lose"

            # GET reflects same
            r2 = requests.get(f"{BASE_URL}/api/profile", headers=auth(tok))
            assert r2.status_code == 200
            t2 = r2.json()["targets"]
            assert t2["target_kcal"] == 1895
            assert t2["target_protein"] == 142
            assert t2["target_carbs"] == 190
            assert t2["target_fat"] == 63
        finally:
            _cleanup(uid)

    def test_onboarded_flag_isolated_update(self):
        """Updating onboarded alone doesn't wipe name."""
        uid, _, tok = _make_user("Flag")
        try:
            requests.put(f"{BASE_URL}/api/profile", headers=auth(tok),
                         json={"name": "Bob"})
            r = requests.put(f"{BASE_URL}/api/profile", headers=auth(tok),
                             json={"onboarded": True})
            assert r.status_code == 200
            p = r.json()["profile"]
            assert p["name"] == "Bob"
            assert p["onboarded"] is True
        finally:
            _cleanup(uid)
