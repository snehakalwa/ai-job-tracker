# AI Job Application Tracker

A full-stack app to track job applications on a status board and check how well your resume matches each job, using an AI model.

**Live demo:** https://ai-job-tracker-ruby.vercel.app

The backend runs on a free plan and sleeps when idle, so the first request after a quiet period can take up to a minute.

Resumes are sent to the Google Gemini API for analysis (email and phone number are removed first). Please don't upload anything you wouldn't want processed that way.

## Features

- Kanban-style board: Saved, Applied, Interview, Offer, Rejected
- Add, move and delete job applications (data is stored in a database)
- Upload a resume (PDF) and get an AI match score, matched and missing skills, and three tips for each job
- Email and phone number are removed from the resume text before it is sent to the AI
- User accounts: sign up and log in with JWT; each user sees only their own jobs (passwords are stored as hashes)
- Backend test suite (pytest) covering auth and per-user data isolation

## Tech stack

- **Frontend:** React, TypeScript, Vite
- **Backend:** Python, FastAPI, SQLModel, SQLite
- **AI:** Google Gemini API
- **PDF parsing:** pypdf

## Run it locally

You need Python 3.10+ and Node.js.

**Backend**

```powershell
cd backend
python -m venv venv
venv\Scripts\python -m pip install -r requirements.txt
```

Create `backend/.env` with your own key from https://aistudio.google.com/apikey:

```
GEMINI_API_KEY=your_key_here
```

```powershell
venv\Scripts\python -m fastapi dev main.py
```

**Frontend** (in a second terminal)

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. API docs are at http://localhost:8000/docs.

## Roadmap

- Background processing for AI analysis
- Docker and deploymentgit add .
