# database.py
from sqlalchemy import create_engine, Column, Integer, String, DateTime
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
import datetime

SQLALCHEMY_DATABASE_URL = "sqlite:///./focus_time_capsule.db"

engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False}
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

class FocusSession(Base):
    __tablename__ = "focus_sessions"

    id = Column(Integer, primary_key=True, index=True)
    task = Column(String, index=True)
    start_time = Column(DateTime, default=datetime.datetime.utcnow)
    duration_seconds = Column(Integer)
    status = Column(String)  # "success" or "failed"
    fail_reason = Column(String, nullable=True)

def init_db():
    Base.metadata.create_all(bind=engine)