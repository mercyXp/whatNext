import os
from datetime import datetime, timezone
from functools import lru_cache
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    create_engine,
    text,
)
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class AnonymousSession(Base):
    __tablename__ = "anonymous_sessions"

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True)
    session_token_hash: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(String, default="active", nullable=False)


class DiscoveryCard(Base):
    __tablename__ = "discovery_cards"
    __table_args__ = (
        UniqueConstraint("anonymous_session_id", "sequence_number"),
        CheckConstraint("sequence_number > 0"),
        CheckConstraint("status in ('active', 'completed')"),
        Index(
            "uq_discovery_cards_one_active_per_session",
            "anonymous_session_id",
            unique=True,
            postgresql_where=text("status = 'active'"),
            sqlite_where=text("status = 'active'"),
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    question_id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), unique=True, default=uuid4)
    anonymous_session_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("anonymous_sessions.id", ondelete="CASCADE"), nullable=False
    )
    sequence_number: Mapped[int] = mapped_column(Integer, nullable=False)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    lead_in: Mapped[str] = mapped_column(Text, default="", nullable=False)
    answer: Mapped[str | None] = mapped_column(Text)
    mentor_response: Mapped[str | None] = mapped_column(Text)
    conversation_stage: Mapped[str | None] = mapped_column(String)
    identified_insights: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    missing_information: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    ready_for_recommendations: Mapped[bool] = mapped_column(default=False, nullable=False)
    relevance_category: Mapped[str | None] = mapped_column(String)
    relevance_reason: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String, default="active", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class GuidanceArtifact(Base):
    __tablename__ = "guidance_artifacts"
    __table_args__ = (
        CheckConstraint("kind in ('possibilities', 'comparison', 'pathway', 'profile_note')"),
        Index("ix_guidance_artifacts_session_kind", "anonymous_session_id", "kind"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    anonymous_session_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("anonymous_sessions.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String, nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )


def ensure_schema(engine: Engine) -> None:
    """Create missing tables and add relevance columns on archives created before them."""
    Base.metadata.create_all(engine)
    dialect = engine.dialect.name
    with engine.begin() as connection:
        if dialect == "sqlite":
            columns = {row[1] for row in connection.execute(text("PRAGMA table_info(discovery_cards)"))}
            if "relevance_category" not in columns:
                connection.execute(text("ALTER TABLE discovery_cards ADD COLUMN relevance_category VARCHAR"))
            if "relevance_reason" not in columns:
                connection.execute(text("ALTER TABLE discovery_cards ADD COLUMN relevance_reason TEXT"))
            return
        connection.execute(text(
            "ALTER TABLE discovery_cards ADD COLUMN IF NOT EXISTS relevance_category text"
        ))
        connection.execute(text(
            "ALTER TABLE discovery_cards ADD COLUMN IF NOT EXISTS relevance_reason text"
        ))


@lru_cache(maxsize=4)
def _engine_for_url(database_url: str) -> Engine:
    connect_args = (
        {"connect_timeout": 10, "prepare_threshold": None}
        if database_url.startswith("postgresql")
        else {}
    )
    return create_engine(database_url, pool_pre_ping=True, connect_args=connect_args)


def get_engine() -> Engine:
    database_url = os.getenv("DATABASE_URL", "").strip()
    if not database_url:
        raise RuntimeError("DATABASE_URL is not configured. Add the Supabase PostgreSQL connection string.")
    if database_url.startswith(("postgres://", "postgresql://")):
        database_url = "postgresql+psycopg://" + database_url.split("://", 1)[1]
    return _engine_for_url(database_url)
