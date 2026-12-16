from datetime import datetime, timedelta, timezone
import os
from secrets import token_urlsafe
from uuid import uuid4

import httpx
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.ai.providers.speech_to_text import get_speech_to_text_provider

app = FastAPI(title="What Next API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

anonymous_sessions: dict[str, dict] = {}


class DiscoveryStartResponse(BaseModel):
    session_id: str
    session_token: str
    expires_at: datetime


class DiscoveryMessageRequest(BaseModel):
    session_id: str
    message: str = Field(min_length=1, max_length=4000)


class DiscoveryMessageResponse(BaseModel):
    assistant_message: str
    conversation_stage: str
    next_question: str
    identified_insights: list[str]
    missing_information: list[str]
    ready_for_recommendations: bool


class TranscriptionResponse(BaseModel):
    text: str


class RealtimeScribeTokenResponse(BaseModel):
    token: str


@app.get("/api/v1/health")
def health():
    return {"status": "ok"}


@app.post("/api/v1/speech/realtime-token", response_model=RealtimeScribeTokenResponse)
async def create_realtime_scribe_token():
    api_key = os.getenv("ELEVENLABS_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="ElevenLabs live transcription is not configured.",
        )

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.post(
                "https://api.elevenlabs.io/v1/single-use-token/realtime_scribe",
                headers={"xi-api-key": api_key},
            )
        response.raise_for_status()
        token = response.json().get("token")
        if not isinstance(token, str) or not token:
            raise ValueError("ElevenLabs returned no realtime transcription token")
    except (httpx.HTTPError, ValueError) as error:
        raise HTTPException(
            status_code=502,
            detail="We couldn't start live transcription. Please try again.",
        ) from error

    return RealtimeScribeTokenResponse(token=token)


@app.post("/api/v1/speech/transcribe", response_model=TranscriptionResponse)
async def transcribe_speech(audio: UploadFile = File(...)):
    content_type = audio.content_type or "application/octet-stream"
    if not content_type.startswith("audio/") and content_type != "application/octet-stream":
        raise HTTPException(status_code=415, detail="Upload an audio recording to transcribe.")

    provider = get_speech_to_text_provider()
    if provider is None:
        raise HTTPException(
            status_code=503,
            detail="Voice transcription is not configured. You can continue by typing.",
        )

    recording = await audio.read(20 * 1024 * 1024 + 1)
    if len(recording) > 20 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="That recording is too large. Please record a shorter response.")
    if not recording:
        raise HTTPException(status_code=400, detail="The recording was empty.")

    try:
        transcript = await provider.transcribe(
            recording,
            audio.filename or "recording.webm",
            content_type,
        )
    except (httpx.HTTPError, ValueError) as error:
        raise HTTPException(
            status_code=502,
            detail="We couldn't transcribe that recording. Please retry or type your response.",
        ) from error
    finally:
        await audio.close()

    return TranscriptionResponse(text=transcript)


@app.post("/api/v1/discovery/start", response_model=DiscoveryStartResponse)
def start_discovery():
    session_id = str(uuid4())
    session_token = token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    anonymous_sessions[session_id] = {
        "token": session_token,
        "expires_at": expires_at,
        "messages": [],
    }
    return DiscoveryStartResponse(
        session_id=session_id,
        session_token=session_token,
        expires_at=expires_at,
    )


@app.post("/api/v1/discovery/message", response_model=DiscoveryMessageResponse)
def discovery_message(request: DiscoveryMessageRequest):
    session = anonymous_sessions.get(request.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Discovery session not found")
    session["messages"].append(request.message)
    turn = len(session["messages"])

    if turn == 1:
        return DiscoveryMessageResponse(
            assistant_message="Thanks for sharing that. Let’s make this useful rather than rushing to a label.",
            conversation_stage="explore_situation",
            next_question="What feels most important to you right now: growing, pivoting, or understanding your options?",
            identified_insights=["The user has begun describing a life situation."],
            missing_information=["strengths", "constraints", "motivations"],
            ready_for_recommendations=False,
        )
    return DiscoveryMessageResponse(
        assistant_message="That gives us a useful direction. Before naming possibilities, I’d like to understand what would make a path realistic for you.",
        conversation_stage="explore_constraints",
        next_question="What matters most: time available, financial security, location, or learning something new?",
        identified_insights=["A user preference or priority has emerged."],
        missing_information=["education", "experience", "location"],
        ready_for_recommendations=turn >= 4,
    )
