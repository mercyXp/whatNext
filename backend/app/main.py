from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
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

from app.ai.classifier import Classification, classify_message, guidance_note
from app.ai.guidance import (
    CompareResponse,
    PathwayResponse,
    PossibilitiesResponse,
    Turn,
    build_comparison,
    build_pathway,
    build_possibilities,
)
from app.ai.local_mentor import local_mentor_reply
from app.ai.providers.mentor import (
    MentorNotConfiguredError,
    MentorProviderError,
    MentorReply,
    generate_mentor_reply,
)
from app.ai.providers.speech_to_text import get_speech_to_text_provider
from app.database import AnonymousSession, DiscoveryCard, GuidanceArtifact, ensure_schema, get_engine

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        ensure_schema(get_engine())
    except Exception:
        logger.exception("Database schema was not prepared at startup")
    yield


app = FastAPI(title="What Next API", version="0.2.0", lifespan=lifespan)
_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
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
    relevance_category: str | None = None
    relevance_reason: str | None = None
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


class SessionBody(BaseModel):
    session_id: UUID


class CompareBody(BaseModel):
    session_id: UUID
    possibility_ids: list[str] = Field(min_length=2, max_length=3)


class PathwayBody(BaseModel):
    session_id: UUID
    possibility_id: str = Field(min_length=1, max_length=80)


class ProfileNoteBody(BaseModel):
    session_id: UUID
    note: str = Field(max_length=2000)


class ProfileNoteResponse(BaseModel):
    note: str


class GuidanceStateResponse(BaseModel):
    possibilities: PossibilitiesResponse | None = None
    comparison: CompareResponse | None = None
    pathway: PathwayResponse | None = None
    profile_note: str = ""


@app.get("/api/v1/health")
def health():
    return {
        "status": "ok",
        "mentor": "openai" if (os.getenv("OPENAI_API_KEY") or "").strip() else "local",
        "speech_batch": bool((os.getenv("OPENAI_API_KEY") or "").strip()),
        "speech_realtime": bool((os.getenv("ELEVENLABS_API_KEY") or "").strip()),
    }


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
        reply, classification = _generate_reply([], is_initial=True)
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
            relevance_category=classification.category,
            relevance_reason=classification.reason,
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
            profile_note = _profile_note(db, request.session_id)
            history = _build_ai_history(completed_cards, current_card, answer, profile_note)
            pending_question = current_card.question
            last_stage = current_card.conversation_stage

        reply, classification = _generate_reply(
            history,
            pending_question=pending_question,
            last_stage=last_stage,
        )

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
            current_card.relevance_category = classification.category
            current_card.relevance_reason = classification.reason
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
                relevance_category=classification.category,
                relevance_reason=classification.reason,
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


@app.post("/api/v1/discovery/possibilities", response_model=PossibilitiesResponse)
def create_possibilities(
    body: SessionBody,
    session_token: str = Header(alias="X-Session-Token", min_length=16),
):
    engine = _configured_engine()
    try:
        with Session(engine, expire_on_commit=False) as db, db.begin():
            _authorize_session(db, body.session_id, session_token)
            result = build_possibilities(_completed_turns(db, body.session_id), _profile_note(db, body.session_id))
            db.add(_artifact(body.session_id, "possibilities", result.model_dump()))
            return result
    except SQLAlchemyError as error:
        logger.exception("Could not save possibilities")
        raise HTTPException(status_code=503, detail="Possibilities could not be saved. Please retry.") from error


@app.post("/api/v1/discovery/compare", response_model=CompareResponse)
def create_comparison(
    body: CompareBody,
    session_token: str = Header(alias="X-Session-Token", min_length=16),
):
    engine = _configured_engine()
    try:
        with Session(engine, expire_on_commit=False) as db, db.begin():
            _authorize_session(db, body.session_id, session_token)
            possibilities = _stored_possibilities(db, body.session_id)
            selected = _select_possibilities(possibilities, body.possibility_ids)
            result = build_comparison(selected)
            db.add(_artifact(body.session_id, "comparison", result.model_dump()))
            return result
    except SQLAlchemyError as error:
        logger.exception("Could not save a comparison")
        raise HTTPException(status_code=503, detail="The comparison could not be saved. Please retry.") from error


@app.post("/api/v1/discovery/pathway", response_model=PathwayResponse)
def create_pathway(
    body: PathwayBody,
    session_token: str = Header(alias="X-Session-Token", min_length=16),
):
    engine = _configured_engine()
    try:
        with Session(engine, expire_on_commit=False) as db, db.begin():
            _authorize_session(db, body.session_id, session_token)
            possibilities = _stored_possibilities(db, body.session_id)
            selected = _select_possibilities(possibilities, [body.possibility_id])
            result = build_pathway(selected[0])
            db.add(_artifact(body.session_id, "pathway", result.model_dump()))
            return result
    except SQLAlchemyError as error:
        logger.exception("Could not save a pathway")
        raise HTTPException(status_code=503, detail="The pathway could not be saved. Please retry.") from error


@app.post("/api/v1/discovery/profile-note", response_model=ProfileNoteResponse)
def save_profile_note(
    body: ProfileNoteBody,
    session_token: str = Header(alias="X-Session-Token", min_length=16),
):
    engine = _configured_engine()
    note = " ".join(body.note.split())
    try:
        with Session(engine, expire_on_commit=False) as db, db.begin():
            _authorize_session(db, body.session_id, session_token)
            db.add(_artifact(body.session_id, "profile_note", {"note": note}))
            return ProfileNoteResponse(note=note)
    except SQLAlchemyError as error:
        logger.exception("Could not save a profile note")
        raise HTTPException(status_code=503, detail="That correction could not be saved. Please retry.") from error


@app.get("/api/v1/discovery/guidance/{session_id}", response_model=GuidanceStateResponse)
def get_guidance(
    session_id: UUID,
    session_token: str = Header(alias="X-Session-Token", min_length=16),
):
    engine = _configured_engine()
    try:
        with Session(engine, expire_on_commit=False) as db:
            _authorize_session(db, session_id, session_token)
            possibilities = _validate_artifact(db, session_id, "possibilities", PossibilitiesResponse)
            comparison = _validate_artifact(db, session_id, "comparison", CompareResponse)
            pathway = _validate_artifact(db, session_id, "pathway", PathwayResponse)
            return GuidanceStateResponse(
                possibilities=possibilities,
                comparison=comparison,
                pathway=pathway,
                profile_note=_profile_note(db, session_id),
            )
    except SQLAlchemyError as error:
        logger.exception("Could not load guidance")
        raise HTTPException(status_code=503, detail="Saved guidance could not be loaded. Please retry.") from error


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
    profile_note: str = "",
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
    if insights or missing_information or profile_note:
        context_parts = ["Use this prior discovery context without treating AI hypotheses as confirmed facts."]
        if profile_note:
            context_parts.append(f"Correction from the person, in their own words: {profile_note}")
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
        relevance_category=card.relevance_category,
        relevance_reason=card.relevance_reason,
        status=card.status,
        created_at=card.created_at,
        completed_at=card.completed_at,
    )


def _generate_reply(
    history: list[dict[str, str]],
    *,
    is_initial: bool = False,
    pending_question: str | None = None,
    last_stage: str | None = None,
) -> tuple[MentorReply, Classification]:
    if is_initial:
        classification = Classification(
            category="A",
            task="opening",
            reason="Opening a discovery conversation.",
            history_used=False,
            supportive=False,
        )
    else:
        latest = ""
        prior: list[dict[str, str]] = []
        skipped_latest = False
        for item in reversed(history):
            if not skipped_latest and item.get("role") == "user":
                latest = item.get("content", "")
                skipped_latest = True
                continue
            prior.append(item)
        prior.reverse()
        classification = classify_message(
            latest,
            prior,
            pending_question=pending_question,
            last_stage=last_stage,
        )
    note = guidance_note(classification)
    try:
        reply = generate_mentor_reply(history, is_initial=is_initial, guidance_note=note)
    except MentorNotConfiguredError:
        logger.info("Using the on-device mentor because no hosted model key is configured")
        reply = local_mentor_reply(
            history,
            classification,
            is_initial=is_initial,
            pending_question=pending_question,
        )
    return reply, classification


def _completed_turns(db: Session, session_id: UUID) -> list[Turn]:
    cards = db.scalars(
        select(DiscoveryCard)
        .where(
            DiscoveryCard.anonymous_session_id == session_id,
            DiscoveryCard.status == "completed",
        )
        .order_by(DiscoveryCard.sequence_number)
    )
    return [Turn(answer=card.answer or "", insights=list(card.identified_insights or [])) for card in cards]


def _profile_note(db: Session, session_id: UUID) -> str:
    payload = _artifact_payload(_latest_artifact(db, session_id, "profile_note"))
    note = payload.get("note", "")
    return note if isinstance(note, str) else ""


def _latest_artifact(db: Session, session_id: UUID, kind: str) -> GuidanceArtifact | None:
    return db.scalar(
        select(GuidanceArtifact)
        .where(
            GuidanceArtifact.anonymous_session_id == session_id,
            GuidanceArtifact.kind == kind,
        )
        .order_by(GuidanceArtifact.created_at.desc())
    )


def _artifact_payload(row: GuidanceArtifact | None) -> dict:
    if row is None:
        return {}
    payload = row.payload
    if isinstance(payload, str):
        payload = json.loads(payload)
    return payload if isinstance(payload, dict) else {}


def _artifact(session_id: UUID, kind: str, payload: dict) -> GuidanceArtifact:
    return GuidanceArtifact(id=uuid4(), anonymous_session_id=session_id, kind=kind, payload=payload)


def _stored_possibilities(db: Session, session_id: UUID) -> PossibilitiesResponse:
    payload = _artifact_payload(_latest_artifact(db, session_id, "possibilities"))
    if not payload:
        raise HTTPException(status_code=409, detail="Look at what is possible before comparing or planning.")
    try:
        return PossibilitiesResponse.model_validate(payload)
    except ValueError as error:
        raise HTTPException(status_code=409, detail="The saved possibilities could not be read. Generate them again.") from error


def _select_possibilities(possibilities: PossibilitiesResponse, ids: list[str]):
    by_id = {item.id: item for item in possibilities.possibilities}
    missing = [item_id for item_id in ids if item_id not in by_id]
    if missing:
        raise HTTPException(status_code=404, detail="One of those possibilities is no longer in the current set.")
    return [by_id[item_id] for item_id in ids]


def _validate_artifact(db: Session, session_id: UUID, kind: str, model: type):
    payload = _artifact_payload(_latest_artifact(db, session_id, kind))
    if not payload:
        return None
    try:
        return model.model_validate(payload)
    except ValueError:
        return None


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
