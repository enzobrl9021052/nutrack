import os
import re
import json
import logging
import uuid
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Literal

import httpx
import jwt
from jwt.algorithms import RSAAlgorithm
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# LLM key
EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY', '')

# Apple auth
APPLE_AUDIENCES = [a.strip() for a in os.environ.get('APPLE_AUDIENCES', '').split(',') if a.strip()]
APPLE_ISSUER = 'https://appleid.apple.com'
APPLE_JWKS_URL = 'https://appleid.apple.com/auth/keys'
_apple_jwks_cache: dict = {"keys": None, "fetched_at": None}

app = FastAPI()
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO,
                    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


# ------------------------- Auth models -------------------------

class SessionExchange(BaseModel):
    session_id: str


class AppleAuthRequest(BaseModel):
    identity_token: str
    email: Optional[str] = None
    full_name: Optional[str] = None


class UserOut(BaseModel):
    user_id: str
    email: str
    name: Optional[str] = None
    picture: Optional[str] = None


# ------------------------- App models -------------------------

class Profile(BaseModel):
    user_id: str
    name: Optional[str] = None
    sex: Literal["male", "female"] = "male"
    age: int = 30
    height_cm: float = 175
    weight_kg: float = 70
    activity_level: Literal["sedentary", "light", "moderate", "active", "very_active"] = "moderate"
    goal: Literal["lose", "maintain", "gain"] = "maintain"
    target_kcal: Optional[float] = None
    target_protein: Optional[float] = None
    target_carbs: Optional[float] = None
    target_fat: Optional[float] = None
    onboarded: bool = False
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ProfileUpdate(BaseModel):
    name: Optional[str] = None
    sex: Optional[Literal["male", "female"]] = None
    age: Optional[int] = None
    height_cm: Optional[float] = None
    weight_kg: Optional[float] = None
    activity_level: Optional[Literal["sedentary", "light", "moderate", "active", "very_active"]] = None
    goal: Optional[Literal["lose", "maintain", "gain"]] = None
    target_kcal: Optional[float] = None
    target_protein: Optional[float] = None
    target_carbs: Optional[float] = None
    target_fat: Optional[float] = None
    onboarded: Optional[bool] = None


class MealCreate(BaseModel):
    name: str
    kcal: float
    protein: float = 0
    carbs: float = 0
    fat: float = 0
    date: Optional[str] = None
    source: Literal["manual", "photo"] = "manual"


class Meal(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    name: str
    kcal: float
    protein: float = 0
    carbs: float = 0
    fat: float = 0
    date: str
    source: str = "manual"
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class PhotoAnalyzeRequest(BaseModel):
    image_base64: str
    mime_type: Optional[str] = "image/jpeg"


class PhotoAnalyzeResult(BaseModel):
    name: str
    kcal: float
    protein: float
    carbs: float
    fat: float
    confidence: Optional[str] = None
    notes: Optional[str] = None


# ------------------------- Auth helpers -------------------------

async def get_current_user(request: Request) -> dict:
    """Extract Bearer token, validate session, return user dict."""
    auth_header = request.headers.get("Authorization") or request.headers.get("authorization")
    if not auth_header or not auth_header.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Authorization header")
    token = auth_header.split(" ", 1)[1].strip()
    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")
    expires_at = session.get("expires_at")
    if expires_at and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at and expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Session expired")
    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


# ------------------------- Auth routes -------------------------

@api_router.post("/auth/session")
async def exchange_session(payload: SessionExchange):
    session_id = payload.session_id
    if not session_id:
        raise HTTPException(400, "Missing session_id")

    async with httpx.AsyncClient(timeout=15) as http:
        try:
            resp = await http.get(
                "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
                headers={"X-Session-ID": session_id},
            )
        except Exception as e:
            logger.exception("Emergent auth call failed")
            raise HTTPException(401, "Auth exchange failed")

    if resp.status_code != 200:
        raise HTTPException(401, f"Auth failed ({resp.status_code})")

    data = resp.json()
    email = data.get("email")
    if not email:
        raise HTTPException(401, "Missing email in auth response")
    name = data.get("name")
    picture = data.get("picture")
    session_token = data.get("session_token")
    if not session_token:
        raise HTTPException(401, "Missing session_token in auth response")

    # Upsert user by email
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": name, "picture": picture,
                      "last_login_at": datetime.now(timezone.utc)}},
        )
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id,
            "email": email,
            "name": name,
            "picture": picture,
            "created_at": datetime.now(timezone.utc),
            "last_login_at": datetime.now(timezone.utc),
        })

    # Store session
    await db.user_sessions.insert_one({
        "session_token": session_token,
        "user_id": user_id,
        "created_at": datetime.now(timezone.utc),
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
    })

    return {
        "session_token": session_token,
        "user": {"user_id": user_id, "email": email, "name": name, "picture": picture},
    }


@api_router.get("/auth/me")
async def auth_me(user: dict = Depends(get_current_user)):
    return {"user": {
        "user_id": user["user_id"],
        "email": user.get("email"),
        "name": user.get("name"),
        "picture": user.get("picture"),
    }}


async def _get_apple_jwks() -> dict:
    now = datetime.now(timezone.utc)
    cached = _apple_jwks_cache
    if cached["keys"] and cached["fetched_at"] and (now - cached["fetched_at"]) < timedelta(hours=1):
        return cached["keys"]
    async with httpx.AsyncClient(timeout=10) as http:
        resp = await http.get(APPLE_JWKS_URL)
    if resp.status_code != 200:
        raise HTTPException(502, "Impossible de contacter Apple")
    data = resp.json()
    _apple_jwks_cache["keys"] = data
    _apple_jwks_cache["fetched_at"] = now
    return data


@api_router.post("/auth/apple")
async def apple_auth(payload: AppleAuthRequest):
    if not APPLE_AUDIENCES:
        raise HTTPException(500, "APPLE_AUDIENCES non configuré")
    token = payload.identity_token
    if not token:
        raise HTTPException(400, "identity_token requis")

    # Decode unverified header to find the correct kid
    try:
        header = jwt.get_unverified_header(token)
    except Exception:
        raise HTTPException(401, "Token invalide")
    kid = header.get("kid")
    if not kid:
        raise HTTPException(401, "Token invalide (kid manquant)")

    jwks = await _get_apple_jwks()
    key_data = next((k for k in jwks.get("keys", []) if k.get("kid") == kid), None)
    if not key_data:
        # Force refresh once in case of key rotation
        _apple_jwks_cache["keys"] = None
        jwks = await _get_apple_jwks()
        key_data = next((k for k in jwks.get("keys", []) if k.get("kid") == kid), None)
    if not key_data:
        raise HTTPException(401, "Clé Apple introuvable")

    try:
        public_key = RSAAlgorithm.from_jwk(json.dumps(key_data))
        claims = jwt.decode(
            token,
            public_key,
            algorithms=["RS256"],
            audience=APPLE_AUDIENCES,
            issuer=APPLE_ISSUER,
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Token expiré")
    except jwt.InvalidAudienceError:
        raise HTTPException(401, "Audience invalide")
    except jwt.InvalidIssuerError:
        raise HTTPException(401, "Émetteur invalide")
    except Exception as e:
        raise HTTPException(401, f"Vérification du token échouée: {e}")

    apple_sub = claims.get("sub")
    if not apple_sub:
        raise HTTPException(401, "sub manquant dans le token")

    # Prefer email from claims (verified), fall back to payload on first sign-in
    email = claims.get("email") or payload.email

    # Upsert by apple_sub (primary key). Also merge with existing google user if same email.
    existing = await db.users.find_one({"apple_sub": apple_sub}, {"_id": 0})
    if not existing and email:
        existing = await db.users.find_one({"email": email}, {"_id": 0})

    if existing:
        user_id = existing["user_id"]
        set_fields: dict = {
            "last_login_at": datetime.now(timezone.utc),
            "apple_sub": apple_sub,
        }
        if not existing.get("email") and email:
            set_fields["email"] = email
        if not existing.get("name") and payload.full_name:
            set_fields["name"] = payload.full_name
        await db.users.update_one({"user_id": user_id}, {"$set": set_fields})
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        new_doc: dict = {
            "user_id": user_id,
            "apple_sub": apple_sub,
            "name": payload.full_name,
            "picture": None,
            "provider": "apple",
            "created_at": datetime.now(timezone.utc),
            "last_login_at": datetime.now(timezone.utc),
        }
        if email:
            new_doc["email"] = email
        await db.users.insert_one(new_doc)

    session_token = f"apple_{uuid.uuid4().hex}"
    await db.user_sessions.insert_one({
        "session_token": session_token,
        "user_id": user_id,
        "created_at": datetime.now(timezone.utc),
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
    })

    user_doc = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    return {
        "session_token": session_token,
        "user": {
            "user_id": user_id,
            "email": user_doc.get("email"),
            "name": user_doc.get("name"),
            "picture": user_doc.get("picture"),
        },
    }


@api_router.post("/auth/logout")
async def auth_logout(request: Request):
    auth_header = request.headers.get("Authorization") or request.headers.get("authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        token = auth_header.split(" ", 1)[1].strip()
        await db.user_sessions.delete_one({"session_token": token})
    return {"ok": True}


@api_router.delete("/account")
async def delete_account(user: dict = Depends(get_current_user)):
    uid = user["user_id"]
    await db.meals.delete_many({"user_id": uid})
    await db.profiles.delete_many({"user_id": uid})
    await db.user_sessions.delete_many({"user_id": uid})
    await db.users.delete_one({"user_id": uid})
    return {"ok": True}


# ------------------------- Helpers -------------------------

def _today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def compute_targets(p: Profile) -> dict:
    if p.sex == "male":
        bmr = 10 * p.weight_kg + 6.25 * p.height_cm - 5 * p.age + 5
    else:
        bmr = 10 * p.weight_kg + 6.25 * p.height_cm - 5 * p.age - 161
    factors = {"sedentary": 1.2, "light": 1.375, "moderate": 1.55, "active": 1.725, "very_active": 1.9}
    tdee = bmr * factors.get(p.activity_level, 1.55)
    if p.goal == "lose":
        target_kcal_calc = tdee - 400
    elif p.goal == "gain":
        target_kcal_calc = tdee + 400
    else:
        target_kcal_calc = tdee
    target_kcal = p.target_kcal if p.target_kcal else round(target_kcal_calc)
    target_protein = p.target_protein if p.target_protein else round((target_kcal * 0.30) / 4)
    target_carbs = p.target_carbs if p.target_carbs else round((target_kcal * 0.40) / 4)
    target_fat = p.target_fat if p.target_fat else round((target_kcal * 0.30) / 9)
    return {
        "bmr": round(bmr),
        "tdee": round(tdee),
        "target_kcal": round(target_kcal),
        "target_protein": round(target_protein),
        "target_carbs": round(target_carbs),
        "target_fat": round(target_fat),
    }


async def get_or_create_profile(user_id: str) -> Profile:
    doc = await db.profiles.find_one({"user_id": user_id}, {"_id": 0})
    if not doc:
        p = Profile(user_id=user_id)
        await db.profiles.insert_one(p.dict())
        return p
    return Profile(**doc)


# ------------------------- Profile routes -------------------------

@api_router.get("/profile")
async def get_profile(user: dict = Depends(get_current_user)):
    p = await get_or_create_profile(user["user_id"])
    return {"profile": p.dict(), "targets": compute_targets(p)}


@api_router.put("/profile")
async def update_profile(update: ProfileUpdate, user: dict = Depends(get_current_user)):
    p = await get_or_create_profile(user["user_id"])
    data = p.dict()
    for k, v in update.dict(exclude_unset=True).items():
        data[k] = v
    data["updated_at"] = datetime.now(timezone.utc)
    await db.profiles.update_one({"user_id": user["user_id"]}, {"$set": data}, upsert=True)
    p = Profile(**data)
    return {"profile": p.dict(), "targets": compute_targets(p)}


# ------------------------- Meals routes -------------------------

@api_router.post("/meals", response_model=Meal)
async def create_meal(data: MealCreate, user: dict = Depends(get_current_user)):
    meal = Meal(
        user_id=user["user_id"],
        name=data.name,
        kcal=data.kcal,
        protein=data.protein,
        carbs=data.carbs,
        fat=data.fat,
        date=data.date or _today_str(),
        source=data.source,
    )
    await db.meals.insert_one(meal.dict())
    return meal


@api_router.get("/meals")
async def list_meals(date: Optional[str] = None, user: dict = Depends(get_current_user)):
    d = date or _today_str()
    cursor = db.meals.find({"user_id": user["user_id"], "date": d}, {"_id": 0}).sort("created_at", 1)
    meals = await cursor.to_list(1000)
    return {"date": d, "meals": meals}


@api_router.delete("/meals/{meal_id}")
async def delete_meal(meal_id: str, user: dict = Depends(get_current_user)):
    res = await db.meals.delete_one({"id": meal_id, "user_id": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "Meal not found")
    return {"ok": True}


@api_router.get("/summary")
async def daily_summary(date: Optional[str] = None, user: dict = Depends(get_current_user)):
    d = date or _today_str()
    p = await get_or_create_profile(user["user_id"])
    targets = compute_targets(p)
    cursor = db.meals.find({"user_id": user["user_id"], "date": d}, {"_id": 0})
    meals = await cursor.to_list(1000)
    totals = {"kcal": 0.0, "protein": 0.0, "carbs": 0.0, "fat": 0.0}
    for m in meals:
        totals["kcal"] += float(m.get("kcal", 0))
        totals["protein"] += float(m.get("protein", 0))
        totals["carbs"] += float(m.get("carbs", 0))
        totals["fat"] += float(m.get("fat", 0))
    return {"date": d, "targets": targets, "totals": totals, "meals": meals}


@api_router.get("/calendar")
async def calendar_range(start: str, end: str, user: dict = Depends(get_current_user)):
    cursor = db.meals.find(
        {"user_id": user["user_id"], "date": {"$gte": start, "$lte": end}},
        {"_id": 0},
    )
    meals = await cursor.to_list(10000)
    days: dict = {}
    for m in meals:
        d = m["date"]
        if d not in days:
            days[d] = {"kcal": 0.0, "protein": 0.0, "carbs": 0.0, "fat": 0.0, "count": 0}
        days[d]["kcal"] += float(m.get("kcal", 0))
        days[d]["protein"] += float(m.get("protein", 0))
        days[d]["carbs"] += float(m.get("carbs", 0))
        days[d]["fat"] += float(m.get("fat", 0))
        days[d]["count"] += 1
    p = await get_or_create_profile(user["user_id"])
    return {"start": start, "end": end, "targets": compute_targets(p), "days": days}


# ------------------------- Photo Analyze -------------------------

def _strip_data_url(b64: str) -> str:
    if b64.startswith("data:"):
        idx = b64.find(",")
        if idx != -1:
            return b64[idx + 1:]
    return b64


def _extract_json(text: str) -> Optional[dict]:
    try:
        return json.loads(text)
    except Exception:
        pass
    m = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if m:
        try:
            return json.loads(m.group(1))
        except Exception:
            pass
    m = re.search(r"\{[\s\S]*\}", text)
    if m:
        try:
            return json.loads(m.group(0))
        except Exception:
            pass
    return None


@api_router.post("/photo/analyze", response_model=PhotoAnalyzeResult)
async def analyze_photo(payload: PhotoAnalyzeRequest, user: dict = Depends(get_current_user)):
    if not EMERGENT_LLM_KEY:
        raise HTTPException(500, "Missing EMERGENT_LLM_KEY")
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent
    except Exception as e:
        raise HTTPException(500, f"LLM library not available: {e}")

    image_b64 = _strip_data_url(payload.image_base64)

    system_msg = (
        "Tu es un expert nutritionniste. On te fournit une photo d'un plat ou d'un aliment. "
        "Estime le contenu nutritionnel pour une portion visible sur l'image. "
        "Réponds STRICTEMENT en JSON valide avec la structure exacte : "
        '{"name": "nom court en français", "kcal": nombre, "protein": grammes, '
        '"carbs": grammes, "fat": grammes, "confidence": "low|medium|high", '
        '"notes": "brève note en français"}. '
        "Aucun texte hors du JSON. Utilise des valeurs numériques (pas de chaînes)."
    )

    session_id = f"food-analyze-{uuid.uuid4()}"
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=system_msg,
    ).with_model("gemini", "gemini-3-flash-preview")

    image_content = ImageContent(image_base64=image_b64)
    user_message = UserMessage(
        text="Analyse cette photo de nourriture et renvoie le JSON demandé.",
        file_contents=[image_content],
    )

    try:
        response = await chat.send_message(user_message)
    except Exception as e:
        raise HTTPException(502, f"Erreur d'analyse IA: {e}")

    text = response if isinstance(response, str) else str(response)
    parsed = _extract_json(text)
    if not parsed:
        raise HTTPException(502, f"Réponse IA non parseable: {text[:200]}")

    def _num(v, default=0.0):
        try:
            return float(v)
        except Exception:
            return default

    return PhotoAnalyzeResult(
        name=str(parsed.get("name", "Aliment"))[:80],
        kcal=_num(parsed.get("kcal", 0)),
        protein=_num(parsed.get("protein", 0)),
        carbs=_num(parsed.get("carbs", 0)),
        fat=_num(parsed.get("fat", 0)),
        confidence=str(parsed.get("confidence", "")) or None,
        notes=str(parsed.get("notes", "")) or None,
    )


@api_router.get("/")
async def root():
    return {"message": "Nutrack API", "status": "ok"}


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup_indexes():
    try:
        # Drop legacy email indexes so we can recreate as a partial-filter index that
        # only enforces uniqueness on real string emails (avoids null collisions from Apple sign-in)
        try:
            info = await db.users.index_information()
            for name, spec in info.items():
                if name == "_id_":
                    continue
                keys = spec.get("key", [])
                if len(keys) == 1 and keys[0][0] == "email":
                    filt = spec.get("partialFilterExpression")
                    if filt != {"email": {"$type": "string"}}:
                        await db.users.drop_index(name)
        except Exception:
            pass
        await db.users.create_index(
            "email",
            unique=True,
            partialFilterExpression={"email": {"$type": "string"}},
        )
        await db.users.create_index("user_id", unique=True)
        await db.users.create_index("apple_sub", unique=True, sparse=True)
        await db.user_sessions.create_index("session_token", unique=True)
        await db.user_sessions.create_index("user_id")
        await db.user_sessions.create_index("expires_at", expireAfterSeconds=0)
    except Exception as e:
        logger.warning(f"Index creation warning: {e}")


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
