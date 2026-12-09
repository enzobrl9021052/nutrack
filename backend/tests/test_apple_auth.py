"""Apple Sign-In backend tests for MacroTrack.

Cannot exercise a real Apple identity_token end-to-end (requires real device +
Apple ID). These tests focus on:
1. Endpoint input validation
2. Rejection of malformed / wrong-signature / wrong-key JWTs
3. APPLE_AUDIENCES env presence
4. apple_sub unique+sparse index on users collection
5. Seeded apple_sub user works with /api/auth/me
"""
import os
import uuid
import base64
import json
from datetime import datetime, timezone, timedelta
from pathlib import Path

import pytest
import requests
import jwt as pyjwt
from dotenv import load_dotenv
from pymongo import MongoClient
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives import serialization

load_dotenv(Path("/app/backend/.env"))
load_dotenv(Path("/app/frontend/.env"))

BASE_URL = (os.environ.get("EXPO_PUBLIC_BACKEND_URL")
            or os.environ.get("EXPO_BACKEND_URL")
            or "").rstrip("/")
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
APPLE_AUDIENCES_ENV = os.environ.get("APPLE_AUDIENCES", "")

assert BASE_URL, "BASE_URL missing"

mclient = MongoClient(MONGO_URL)
mdb = mclient[DB_NAME]


# ---------- 1. Env config ----------
class TestAppleEnv:
    def test_apple_audiences_present(self):
        auds = [a.strip() for a in APPLE_AUDIENCES_ENV.split(",") if a.strip()]
        assert "com.emergent.macrotracker.mnmmb1" in auds
        assert "host.exp.Exponent" in auds


# ---------- 2. Endpoint validation ----------
class TestAppleEndpointValidation:
    def test_missing_identity_token(self):
        r = requests.post(f"{BASE_URL}/api/auth/apple", json={})
        assert r.status_code in (400, 422), r.text

    def test_empty_identity_token(self):
        r = requests.post(f"{BASE_URL}/api/auth/apple",
                          json={"identity_token": ""})
        # empty string -> 400 (identity_token requis) or 401 (invalid)
        assert r.status_code in (400, 401, 422), r.text

    def test_garbage_identity_token(self):
        r = requests.post(f"{BASE_URL}/api/auth/apple",
                          json={"identity_token": "not-a-jwt-at-all"})
        assert r.status_code == 401
        # French error message expected
        body = r.text.lower()
        assert "token invalide" in body or "invalide" in body

    def test_hs256_self_signed_token(self):
        """Wrong algo / self-signed -> should be rejected (no kid, invalid)."""
        payload = {
            "sub": "fake-user",
            "iss": "https://appleid.apple.com",
            "aud": "com.emergent.macrotracker.mnmmb1",
            "exp": datetime.now(timezone.utc) + timedelta(hours=1),
        }
        tok = pyjwt.encode(payload, "secret", algorithm="HS256")
        r = requests.post(f"{BASE_URL}/api/auth/apple",
                          json={"identity_token": tok})
        assert r.status_code == 401, r.text

    def test_rs256_random_key_no_matching_kid(self):
        """Syntactically valid RS256 JWT with a kid not in Apple JWKS."""
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        priv_pem = key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
        payload = {
            "sub": "fake-user",
            "iss": "https://appleid.apple.com",
            "aud": "com.emergent.macrotracker.mnmmb1",
            "exp": datetime.now(timezone.utc) + timedelta(hours=1),
        }
        tok = pyjwt.encode(payload, priv_pem, algorithm="RS256",
                           headers={"kid": "totally-fake-kid-xyz-123"})
        r = requests.post(f"{BASE_URL}/api/auth/apple",
                          json={"identity_token": tok})
        assert r.status_code == 401, r.text
        body = r.text.lower()
        # Should mention key not found or invalid
        assert ("clé apple introuvable" in body
                or "introuvable" in body
                or "invalide" in body
                or "vérification" in body)


# ---------- 3. Mongo indexes ----------
class TestAppleIndexes:
    def test_apple_sub_index_unique_sparse(self):
        info = mdb.users.index_information()
        matching = [(name, spec) for name, spec in info.items()
                    if spec.get("key") == [("apple_sub", 1)]]
        assert matching, "apple_sub index not found on users collection"
        _, spec = matching[0]
        assert spec.get("unique") is True, f"apple_sub not unique: {spec}"
        assert spec.get("sparse") is True, f"apple_sub not sparse: {spec}"

    def test_email_index_unique_sparse(self):
        info = mdb.users.index_information()
        matching = [(name, spec) for name, spec in info.items()
                    if spec.get("key") == [("email", 1)]]
        assert matching, "email index not found"
        _, spec = matching[0]
        assert spec.get("unique") is True
        # Either sparse=True or a partialFilterExpression restricted to string emails
        # both prevent null-email collisions.
        is_sparse = spec.get("sparse") is True
        pfe = spec.get("partialFilterExpression")
        has_partial = pfe is not None and dict(pfe).get("email") is not None
        assert is_sparse or has_partial, (
            f"email index must be sparse or use partialFilterExpression to avoid null collisions: {spec}"
        )


# ---------- 4. Seeded apple user works with /api/auth/me ----------
class TestSeededAppleUser:
    def test_seeded_apple_user_auth_me(self):
        uid = f"TEST_apple_user_{uuid.uuid4().hex[:8]}"
        apple_sub = f"TEST_applesub_{uuid.uuid4().hex[:8]}"
        email = f"TEST_apple_{uuid.uuid4().hex[:6]}@privaterelay.appleid.com"
        token = f"TEST_apple_tok_{uuid.uuid4().hex}"
        mdb.users.insert_one({
            "user_id": uid,
            "apple_sub": apple_sub,
            "email": email,
            "name": "Apple Tester",
            "provider": "apple",
            "created_at": datetime.now(timezone.utc),
        })
        mdb.user_sessions.insert_one({
            "session_token": token,
            "user_id": uid,
            "created_at": datetime.now(timezone.utc),
            "expires_at": datetime.now(timezone.utc) + timedelta(days=1),
        })
        try:
            r = requests.get(
                f"{BASE_URL}/api/auth/me",
                headers={"Authorization": f"Bearer {token}"},
            )
            assert r.status_code == 200, r.text
            data = r.json()
            assert data["user"]["user_id"] == uid
            assert data["user"]["email"] == email
            assert data["user"]["name"] == "Apple Tester"
        finally:
            mdb.users.delete_one({"user_id": uid})
            mdb.user_sessions.delete_many({"user_id": uid})

    def test_null_email_apple_users_coexist(self):
        """Sparse email index must allow multiple apple users with null email."""
        u1 = f"TEST_apple_noemail_{uuid.uuid4().hex[:6]}"
        u2 = f"TEST_apple_noemail_{uuid.uuid4().hex[:6]}"
        sub1 = f"TEST_sub_{uuid.uuid4().hex[:8]}"
        sub2 = f"TEST_sub_{uuid.uuid4().hex[:8]}"
        try:
            mdb.users.insert_one({
                "user_id": u1, "apple_sub": sub1, "email": None,
                "provider": "apple",
                "created_at": datetime.now(timezone.utc),
            })
            # This second insert would fail with a non-sparse unique email index
            mdb.users.insert_one({
                "user_id": u2, "apple_sub": sub2, "email": None,
                "provider": "apple",
                "created_at": datetime.now(timezone.utc),
            })
            found = list(mdb.users.find(
                {"user_id": {"$in": [u1, u2]}}, {"_id": 0, "user_id": 1}
            ))
            assert len(found) == 2
        finally:
            mdb.users.delete_many({"user_id": {"$in": [u1, u2]}})
