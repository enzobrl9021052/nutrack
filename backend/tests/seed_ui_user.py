"""Seed an onboarded test user + session row for UI testing. Prints token."""
import os
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(Path("/app/backend/.env"))
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]

mclient = MongoClient(MONGO_URL)
mdb = mclient[DB_NAME]

uid = f"TEST_ui_{uuid.uuid4().hex[:8]}"
email = f"TEST_ui_{uuid.uuid4().hex[:6]}@example.com"
token = f"TEST_tok_{uuid.uuid4().hex}"

mdb.users.insert_one({
    "user_id": uid, "email": email, "name": "UI Tester",
    "picture": None, "created_at": datetime.now(timezone.utc),
})
mdb.user_sessions.insert_one({
    "session_token": token, "user_id": uid,
    "created_at": datetime.now(timezone.utc),
    "expires_at": datetime.now(timezone.utc) + timedelta(days=1),
})
mdb.profiles.insert_one({
    "user_id": uid, "name": "UI Tester", "sex": "female", "age": 30,
    "height_cm": 165, "weight_kg": 60, "activity_level": "moderate",
    "goal": "maintain", "onboarded": True,
    "created_at": datetime.now(timezone.utc),
    "updated_at": datetime.now(timezone.utc),
})

print(f"UID={uid}")
print(f"EMAIL={email}")
print(f"TOKEN={token}")
