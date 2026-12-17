from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import logging
import os
from pathlib import Path
from secrets import token_urlsafe
from uuid import UUID, uuid4

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field

from app.ai.providers.mentor import (
    MentorNotConfiguredError,
    MentorProviderError,
    generate_mentor_reply,
)
from app.ai.providers.speech_to_text import get_speech_to_text_provider
from app.database import AnonymousSession, DiscoveryCard, get_engine

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

logger = logging.getLogger(__name__)
app = FastAPI(title="What Next API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class DiscoveryCardResponse(BaseModel):
    id: str
    question_id: str
    sequence_number: int
    question: str
    lead_in: str
    answer: str | None
    mentor_response: str | None
    conversation_stage: str | None
    identified_insights: list[str]
    missing_information: list[str]
    ready_for_recommendations: bool
    status: str
    created_at: datetime
    completed_at: datetime | None


class DiscoveryStartResponse(BaseModel):
    session_id: str
    session_token: str
    expires_at: datetime
    active_card: DiscoveryCardResponse
    completed_cards: list[DiscoveryCardResponse]


class DiscoveryMessageRequest(BaseModel):
    session_id: UUID
    question_id: UUID
    message: str = Field(min_length=1, max_length=4000)


class DiscoverySessionResponse(BaseModel):
    session_id: str
    active_card: DiscoveryCardResponse
    completed_cards: list[DiscoveryCardResponse]


class DiscoveryMessageResponse(BaseModel):
    completed_card: DiscoveryCardResponse
    active_card: DiscoveryCardResponse
    assistant_message: str
    conversation_stage: str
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
    engine = _configured_engine()
    try:
        with engine.connect() as connection:
            connection.execute(text("select 1"))
        reply = generate_mentor_reply([], is_initial=True)
        session_id = uuid4()
        session_token = token_urlsafe(32)
        expires_at = datetime.now(timezone.utc) + timedelta(days=7)
        active_card = DiscoveryCard(
            id=uuid4(),
            question_id=uuid4(),
            anonymous_session_id=session_id,
            sequence_number=1,
            question=reply.next_question,
            lead_in=reply.assistant_message,
            conversation_stage=reply.conversation_stage,
            identified_insights=reply.identified_insights,
            missing_information=reply.missing_information,
            ready_for_recommendations=reply.ready_for_recommendations,
        )
        with Session(engine, expire_on_commit=False) as db, db.begin():
            db.add(AnonymousSession(
                id=session_id,
                session_token_hash=_hash_session_token(session_token),
                expires_at=expires_at,
                status="active",
            ))
            db.add(active_card)
        return DiscoveryStartResponse(
            session_id=str(session_id),
            session_token=session_token,
            expires_at=expires_at,
            active_card=_serialize_card(active_card),
            completed_cards=[],
        )
    except MentorNotConfiguredError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except MentorProviderError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    except SQLAlchemyError as error:
        logger.exception("Could not start a persistent discovery session")
        raise HTTPException(
            status_code=503,
            detail="The discovery archive could not reach its database. Check DATABASE_URL and the Supabase migration.",
        ) from error


@app.get("/api/v1/discovery/session/{session_id}", response_model=DiscoverySessionResponse)
def get_discovery_session(
    session_id: UUID,
    session_token: str = Header(alias="X-Session-Token", min_length=16),
):
    engine = _configured_engine()
    try:
        with Session(engine, expire_on_commit=False) as db:
            _authorize_session(db, session_id, session_token)
            completed_cards = list(db.scalars(
                select(DiscoveryCard)
                .where(
                    DiscoveryCard.anonymous_session_id == session_id,
                    DiscoveryCard.status == "completed",
                )
                .order_by(DiscoveryCard.sequence_number)
            ))
            active_card = db.scalar(
                select(DiscoveryCard).where(
                    DiscoveryCard.anonymous_session_id == session_id,
                    DiscoveryCard.status == "active",
                )
            )
            if active_card is None:
                raise HTTPException(status_code=409, detail="This discovery session has no active question.")
            return DiscoverySessionResponse(
                session_id=str(session_id),
                active_card=_serialize_card(active_card),
                completed_cards=[_serialize_card(card) for card in completed_cards],
            )
    except SQLAlchemyError as error:
        logger.exception("Could not load a discovery session")
        raise HTTPException(
            status_code=503,
            detail="The discovery archive could not be loaded. Please try again.",
        ) from error


@app.post("/api/v1/discovery/message", response_model=DiscoveryMessageResponse)
def discovery_message(
    request: DiscoveryMessageRequest,
    session_token: str = Header(alias="X-Session-Token", min_length=16),
):
    answer = request.message.strip()
    if not answer:
        raise HTTPException(status_code=422, detail="Write a response before sending.")

    engine = _configured_engine()
    try:
        with Session(engine, expire_on_commit=False) as db:
            _authorize_session(db, request.session_id, session_token)
            current_card = _find_question_card(db, request.session_id, request.question_id, lock=True)
            if current_card is None:
                raise HTTPException(status_code=404, detail="That question is no longer active.")
            if current_card.status == "completed":
                if current_card.answer != answer:
                    raise HTTPException(status_code=409, detail="That question has already been answered.")
                next_card = _find_next_active_card(db, request.session_id, current_card.sequence_number)
                if next_card is None:
                    raise HTTPException(status_code=409, detail="The next question is not available yet.")
                return _message_response(current_card, next_card)

            completed_cards = list(db.scalars(
                select(DiscoveryCard)
                .where(
                    DiscoveryCard.anonymous_session_id == request.session_id,
                    DiscoveryCard.status == "completed",
                )
                .order_by(DiscoveryCard.sequence_number)
            ))
            history = _build_ai_history(completed_cards, current_card, answer)

        reply = generate_mentor_reply(history)

        with Session(engine, expire_on_commit=False) as db, db.begin():
            _authorize_session(db, request.session_id, session_token)
            current_card = _find_question_card(db, request.session_id, request.question_id, lock=True)
            if current_card is None:
                raise HTTPException(status_code=404, detail="That question is no longer active.")
            if current_card.status == "completed":
                if current_card.answer != answer:
                    raise HTTPException(status_code=409, detail="That question has already been answered.")
                next_card = _find_next_active_card(db, request.session_id, current_card.sequence_number)
                if next_card is None:
                    raise HTTPException(status_code=409, detail="The next question is not available yet.")
                return _message_response(current_card, next_card)

            current_card.answer = answer
            current_card.mentor_response = reply.assistant_message
            current_card.conversation_stage = reply.conversation_stage
            current_card.identified_insights = reply.identified_insights
            current_card.missing_information = reply.missing_information
            current_card.ready_for_recommendations = reply.ready_for_recommendations
            current_card.status = "completed"
            current_card.completed_at = datetime.now(timezone.utc)
            db.flush()
            next_card = DiscoveryCard(
                id=uuid4(),
                question_id=uuid4(),
                anonymous_session_id=request.session_id,
                sequence_number=current_card.sequence_number + 1,
                question=reply.next_question,
                lead_in=reply.assistant_message,
                conversation_stage=reply.conversation_stage,
                identified_insights=reply.identified_insights,
                missing_information=reply.missing_information,
                ready_for_recommendations=reply.ready_for_recommendations,
            )
            db.add(next_card)
            db.flush()
            return _message_response(current_card, next_card)
    except MentorNotConfiguredError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except MentorProviderError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    except SQLAlchemyError as error:
        logger.exception("Could not save a discovery response")
        raise HTTPException(
            status_code=503,
            detail="Your response could not be saved to the archive. Please retry.",
        ) from error


def _configured_engine():
    try:
        return get_engine()
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


def _hash_session_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _authorize_session(db: Session, session_id: UUID, token: str) -> AnonymousSession:
    session = db.get(AnonymousSession, session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Discovery session not found.")
    if not hmac.compare_digest(session.session_token_hash, _hash_session_token(token)):
        raise HTTPException(status_code=401, detail="This discovery session could not be verified.")
    expires_at = session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if session.status != "active" or expires_at <= datetime.now(timezone.utc):
        raise HTTPException(status_code=410, detail="This discovery session has expired.")
    return session


def _find_question_card(
    db: Session,
    session_id: UUID,
    question_id: UUID,
    lock: bool = False,
) -> DiscoveryCard | None:
    query = select(DiscoveryCard).where(
        DiscoveryCard.anonymous_session_id == session_id,
        DiscoveryCard.question_id == question_id,
    )
    if lock:
        query = query.with_for_update()
    return db.scalar(query)


def _find_next_active_card(db: Session, session_id: UUID, sequence_number: int) -> DiscoveryCard | None:
    return db.scalar(select(DiscoveryCard).where(
        DiscoveryCard.anonymous_session_id == session_id,
        DiscoveryCard.sequence_number == sequence_number + 1,
        DiscoveryCard.status == "active",
    ))


def _build_ai_history(
    completed_cards: list[DiscoveryCard],
    current_card: DiscoveryCard,
    answer: str,
) -> list[dict[str, str]]:
    history: list[dict[str, str]] = []
    insights: list[str] = []
    missing_information: list[str] = []
    for card in completed_cards:
        question = f"{card.lead_in}\n{card.question}".strip() if card.sequence_number == 1 else card.question
        history.extend([
            {"role": "assistant", "content": question},
            {"role": "user", "content": card.answer or ""},
        ])
        if card.mentor_response:
            history.append({"role": "assistant", "content": card.mentor_response})
        insights.extend(card.identified_insights)
        missing_information.extend(card.missing_information)
    insights.extend(current_card.identified_insights)
    missing_information.extend(current_card.missing_information)
    if insights or missing_information:
        context_parts = ["Use this prior discovery context without treating AI hypotheses as confirmed facts."]
        if insights:
            context_parts.append(f"Identified insights: {'; '.join(dict.fromkeys(insights))}")
        if missing_information:
            context_parts.append(f"Still useful to learn: {'; '.join(dict.fromkeys(missing_information))}")
        history.append({"role": "system", "content": " ".join(context_parts)})
    history.extend([
        {"role": "assistant", "content": current_card.question},
        {"role": "user", "content": answer},
    ])
    return history


def _serialize_card(card: DiscoveryCard) -> DiscoveryCardResponse:
    return DiscoveryCardResponse(
        id=str(card.id),
        question_id=str(card.question_id),
        sequence_number=card.sequence_number,
        question=card.question,
        lead_in=card.lead_in,
        answer=card.answer,
        mentor_response=card.mentor_response,
        conversation_stage=card.conversation_stage,
        identified_insights=card.identified_insights,
        missing_information=card.missing_information,
        ready_for_recommendations=card.ready_for_recommendations,
        status=card.status,
        created_at=card.created_at,
        completed_at=card.completed_at,
    )


def _message_response(
    completed_card: DiscoveryCard,
    active_card: DiscoveryCard,
) -> DiscoveryMessageResponse:
    return DiscoveryMessageResponse(
        completed_card=_serialize_card(completed_card),
        active_card=_serialize_card(active_card),
        assistant_message=completed_card.mentor_response or "",
        conversation_stage=completed_card.conversation_stage or "",
        identified_insights=completed_card.identified_insights,
        missing_information=completed_card.missing_information,
        ready_for_recommendations=completed_card.ready_for_recommendations,
    )
