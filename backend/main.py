import json
import os
from datetime import datetime, timedelta, timezone

import jwt
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from google import genai
from pwdlib import PasswordHash
from pypdf import PdfReader
import re
from sqlmodel import Field, Session, SQLModel, create_engine, func, select

load_dotenv()
SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    raise RuntimeError("Add SECRET_KEY to backend/.env")

client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
hasher = PasswordHash.recommended()
bearer = HTTPBearer()


class ApplicationCreate(SQLModel):
    company: str
    role: str
    status: str = "Saved"
    job_description: str = ""


class Application(ApplicationCreate, table=True):
    id: int | None = Field(default=None, primary_key=True)
    user_id: int | None = Field(default=None, index=True)
    match_score: int | None = None
    analysis: str = ""


class StatusUpdate(SQLModel):
    status: str


class Credentials(SQLModel):
    email: str
    password: str


class User(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    email: str = Field(unique=True, index=True)
    password_hash: str

DAILY_LIMIT_PER_USER = int(os.getenv("DAILY_LIMIT_PER_USER", "10"))
DAILY_LIMIT_TOTAL = int(os.getenv("DAILY_LIMIT_TOTAL", "100"))


def utc_now():
    return datetime.now(timezone.utc)


class AnalysisLog(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(index=True)
    created_at: datetime = Field(default_factory=utc_now, index=True)


db_url = os.getenv("DATABASE_URL", "sqlite:///jobs.db")
if db_url.startswith("postgres://"):
    db_url = db_url.replace("postgres://", "postgresql+psycopg://", 1)
elif db_url.startswith("postgresql://"):
    db_url = db_url.replace("postgresql://", "postgresql+psycopg://", 1)
engine = create_engine(db_url, pool_pre_ping=True)
SQLModel.metadata.create_all(engine)

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


def make_token(user_id: int):
    expires = datetime.now(timezone.utc) + timedelta(days=7)
    return jwt.encode(
        {"sub": str(user_id), "exp": expires}, SECRET_KEY, algorithm="HS256"
    )


def current_user_id(
    creds: HTTPAuthorizationCredentials = Depends(bearer),
) -> int:
    try:
        payload = jwt.decode(creds.credentials, SECRET_KEY, algorithms=["HS256"])
        return int(payload["sub"])
    except Exception:
        raise HTTPException(401, "Invalid or expired token")


def get_own_job(session: Session, app_id: int, user_id: int) -> Application:
    job = session.get(Application, app_id)
    if not job or job.user_id != user_id:
        raise HTTPException(404, "Application not found")
    return job


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/signup")
def signup(data: Credentials):
    email = data.email.strip().lower()
    if len(data.password) < 8:
        raise HTTPException(400, "Password must be at least 8 characters")
    with Session(engine) as session:
        if session.exec(select(User).where(User.email == email)).first():
            raise HTTPException(400, "Email already registered")
        user = User(email=email, password_hash=hasher.hash(data.password))
        session.add(user)
        session.commit()
        session.refresh(user)
        return {"token": make_token(user.id)}


@app.post("/api/login")
def login(data: Credentials):
    email = data.email.strip().lower()
    with Session(engine) as session:
        user = session.exec(select(User).where(User.email == email)).first()
        if not user or not hasher.verify(data.password, user.password_hash):
            raise HTTPException(401, "Wrong email or password")
        return {"token": make_token(user.id)}


@app.get("/api/applications")
def list_applications(user_id: int = Depends(current_user_id)):
    with Session(engine) as session:
        query = select(Application).where(Application.user_id == user_id)
        return session.exec(query).all()


@app.post("/api/applications")
def add_application(
    data: ApplicationCreate, user_id: int = Depends(current_user_id)
):
    with Session(engine) as session:
        application = Application.model_validate(data, update={"user_id": user_id})
        session.add(application)
        session.commit()
        session.refresh(application)
        return application


@app.patch("/api/applications/{app_id}")
def update_status(
    app_id: int, data: StatusUpdate, user_id: int = Depends(current_user_id)
):
    with Session(engine) as session:
        job = get_own_job(session, app_id, user_id)
        job.status = data.status
        session.add(job)
        session.commit()
        session.refresh(job)
        return job


@app.delete("/api/applications/{app_id}")
def delete_application(app_id: int, user_id: int = Depends(current_user_id)):
    with Session(engine) as session:
        job = get_own_job(session, app_id, user_id)
        session.delete(job)
        session.commit()
        return {"deleted": app_id}


def read_resume_text(file: UploadFile) -> str:
    try:
        reader = PdfReader(file.file)
        return "\n".join(page.extract_text() or "" for page in reader.pages)
    except Exception:
        raise HTTPException(400, "Could not read this PDF")


def remove_contact_info(text: str) -> str:
    text = re.sub(r"[\w.+-]+@[\w-]+\.[\w.-]+", "[email]", text)
    return re.sub(r"\+?\d[\d\s-]{8,}\d", "[phone]", text)


def run_analysis(file: UploadFile, job_description: str) -> dict:
    resume = remove_contact_info(read_resume_text(file))
    prompt = f"""Compare this resume with the job description.
Return only JSON with these keys:
score (integer 0-100), matched_skills (list), missing_skills (list),
suggestions (list of 3 short, specific tips to improve the resume for this job).

Resume:
{resume}

Job description:
{job_description}"""
    try:
        response = client.models.generate_content(
            model="gemini-3.6-flash",
            contents=prompt,
            config={"response_mime_type": "application/json"},
        )
        return json.loads(response.text)
    except Exception as e:
        print("AI error:", e)
        raise HTTPException(502, "AI request failed")

def check_daily_limits(session: Session, user_id: int):
    since = utc_now() - timedelta(days=1)
    total = session.exec(
        select(func.count()).select_from(AnalysisLog).where(AnalysisLog.created_at > since)
    ).one()
    mine = session.exec(
        select(func.count())
        .select_from(AnalysisLog)
        .where(AnalysisLog.created_at > since, AnalysisLog.user_id == user_id)
    ).one()
    if mine >= DAILY_LIMIT_PER_USER:
        raise HTTPException(429, "Daily analysis limit reached. Try again tomorrow.")
    if total >= DAILY_LIMIT_TOTAL:
        raise HTTPException(429, "The app has reached its daily analysis limit.")


@app.post("/api/applications/{app_id}/analyze")
def analyze_application(
    app_id: int, file: UploadFile, user_id: int = Depends(current_user_id)
):
    with Session(engine) as session:
        job = get_own_job(session, app_id, user_id)
        if not job.job_description.strip():
            raise HTTPException(400, "Add a job description first")
        check_daily_limits(session, user_id)
        session.add(AnalysisLog(user_id=user_id))
        session.commit()
        result = run_analysis(file, job.job_description)
        job.match_score = result["score"]
        job.analysis = json.dumps(result)
        session.add(job)
        session.commit()
        session.refresh(job)
        return job