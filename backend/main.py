from fastapi import FastAPI, Form, HTTPException, UploadFile
import re
from pypdf import PdfReader
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Field, Session, SQLModel, create_engine, select

class ApplicationCreate(SQLModel):
    company: str
    role: str
    status: str = "Saved"
    job_description: str = ""

class Application(ApplicationCreate, table=True):
    id: int | None = Field(default=None, primary_key=True)

engine = create_engine("sqlite:///jobs.db")
SQLModel.metadata.create_all(engine)

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/api/health")
def health():
    return {"status": "ok"}

@app.post("/api/applications")
def add_application(data: ApplicationCreate):
    with Session(engine) as session:
        application = Application.model_validate(data)
        session.add(application)
        session.commit()
        session.refresh(application)
        return application

@app.get("/api/applications")
def list_applications():
    with Session(engine) as session:
        return session.exec(select(Application)).all()
class StatusUpdate(SQLModel):
    status: str

@app.patch("/api/applications/{app_id}")
def update_status(app_id: int, data: StatusUpdate):
    with Session(engine) as session:
        job = session.get(Application, app_id)
        if not job:
            raise HTTPException(404, "Application not found")
        job.status = data.status
        session.add(job)
        session.commit()
        session.refresh(job)
        return job

@app.delete("/api/applications/{app_id}")
def delete_application(app_id: int):
    with Session(engine) as session:
        job = session.get(Application, app_id)
        if not job:
            raise HTTPException(404, "Application not found")
        session.delete(job)
        session.commit()
        return {"deleted": app_id}

@app.post("/api/resume")
def read_resume(file: UploadFile):
    try:
        reader = PdfReader(file.file)
        text = "\n".join(page.extract_text() for page in reader.pages)
    except Exception:
        raise HTTPException(400, "Could not read this PDF")
    return {"text": text}

SKILLS = ["Python", "Java", "SQL", "React", "JavaScript", "TypeScript",
          "HTML", "CSS", "FastAPI", "Git", "AWS", "Docker",
          "Machine Learning", "NLP"]

def find_skills(text):
    return {s for s in SKILLS
            if re.search(rf"(?<!\w){re.escape(s)}(?!\w)", text, re.IGNORECASE)}

@app.post("/api/match")
def match_resume(file: UploadFile, job_description: str = Form()):
    resume_skills = find_skills(read_resume(file)["text"])
    job_skills = find_skills(job_description)
    matched = job_skills & resume_skills
    return {
        "score": round(100 * len(matched) / len(job_skills)) if job_skills else None,
        "matched": sorted(matched),
        "missing": sorted(job_skills - resume_skills),
    }