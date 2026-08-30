# main.py
from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from typing import List, Optional
import os
import requests
import json
import datetime

import database
from database import SessionLocal, FocusSession, init_db

app = FastAPI(title="Focus Time Capsule API")

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Dependency
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

@app.on_event("startup")
def on_startup():
    init_db()

# ---------- CRUD endpoints ----------

@app.post("/sessions", response_model=dict)
def create_session(session_data: dict, db: Session = Depends(get_db)):
    """Create a new focus session record."""
    task = session_data.get("task")
    duration_seconds = session_data.get("duration_seconds")
    status = session_data.get("status")
    fail_reason = session_data.get("fail_reason")

    if not task or not duration_seconds or not status:
        raise HTTPException(status_code=400, detail="Missing required fields")

    if status not in ["success", "failed"]:
        raise HTTPException(status_code=400, detail="Invalid status")

    new_session = FocusSession(
        task=task,
        duration_seconds=duration_seconds,
        status=status,
        fail_reason=fail_reason,
    )
    db.add(new_session)
    db.commit()
    db.refresh(new_session)
    return {
        "id": new_session.id,
        "task": new_session.task,
        "start_time": new_session.start_time.isoformat(),
        "duration_seconds": new_session.duration_seconds,
        "status": new_session.status,
        "fail_reason": new_session.fail_reason,
    }

@app.get("/sessions", response_model=List[dict])
def get_sessions(db: Session = Depends(get_db)):
    """Get all focus sessions ordered by start_time descending."""
    sessions = db.query(FocusSession).order_by(FocusSession.start_time.desc()).all()
    return [
        {
            "id": s.id,
            "task": s.task,
            "start_time": s.start_time.isoformat(),
            "duration_seconds": s.duration_seconds,
            "status": s.status,
            "fail_reason": s.fail_reason,
        }
        for s in sessions
    ]

@app.get("/stats")
def get_stats(db: Session = Depends(get_db)):
    """Return aggregated statistics for charts."""
    sessions = db.query(FocusSession).all()
    total = len(sessions)
    success = sum(1 for s in sessions if s.status == "success")
    failed = total - success

    # Distribution by day of week (0=Monday, 6=Sunday)
    day_counts = [0] * 7
    for s in sessions:
        day_index = s.start_time.weekday()
        day_counts[day_index] += 1

    # Average duration of successful sessions
    success_durations = [s.duration_seconds for s in sessions if s.status == "success"]
    avg_success_duration = (
        sum(success_durations) / len(success_durations) if success_durations else 0
    )

    return {
        "total_sessions": total,
        "success_count": success,
        "failed_count": failed,
        "success_rate": success / total if total > 0 else 0,
        "day_of_week_counts": day_counts,
        "avg_success_duration_seconds": avg_success_duration,
    }

# ---------- AI endpoint ----------

def call_ai(prompt: str, api_key: str) -> str:
    """Call OpenRouter API (or any compatible) to generate a response."""
    if not api_key:
        raise ValueError("API key is required")
    
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": "mistralai/mistral-7b-instruct",  # You can change model
        "messages": [
            {"role": "system", "content": "You are a harsh but motivating productivity coach. Respond in Russian."},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.7,
    }
    
    try:
        response = requests.post(
            "https://openrouter.ai/api/v1/chat/completions",
            headers=headers,
            json=payload,
            timeout=30,
        )
        response.raise_for_status()
        data = response.json()
        return data["choices"][0]["message"]["content"]
    except Exception as e:
        raise RuntimeError(f"AI API error: {str(e)}")

@app.post("/ai-report")
def generate_ai_report(body: dict, db: Session = Depends(get_db)):
    """Generate an AI roast & motivate report based on all sessions."""
    api_key = body.get("api_key") or os.getenv("AI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=400, detail="API key not provided. Set AI_API_KEY environment variable or pass in request.")

    sessions = db.query(FocusSession).order_by(FocusSession.start_time).all()
    if not sessions:
        return {"report": "Нет данных для анализа. Пока ты не сделал ни одной сессии!"}

    # Build prompt
    lines = []
    lines.append("Вот мои сессии фокуса за всё время:")
    for s in sessions:
        date_str = s.start_time.strftime("%Y-%m-%d %H:%M")
        if s.status == "success":
            lines.append(f"- {date_str}: {s.task} — Успех ({s.duration_seconds//60} мин)")
        else:
            reason = s.fail_reason or "не указана"
            lines.append(f"- {date_str}: {s.task} — Провал ({s.duration_seconds//60} мин), причина: {reason}")
    
    prompt = "\n".join(lines)
    prompt += "\n\nПроанализируй мою продуктивность. Дай ироничный, слегка токсичный, но мотивирующий разбор. Укажи на слабые места и предложи, как улучшиться. Будь краток (до 300 слов)."

    try:
        report = call_ai(prompt, api_key)
        return {"report": report}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)