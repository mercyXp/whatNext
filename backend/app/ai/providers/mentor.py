import os
from typing import Any

import httpx
from pydantic import BaseModel, Field, ValidationError


class MentorReply(BaseModel):
    assistant_message: str = Field(min_length=1, max_length=1200)
    conversation_stage: str = Field(min_length=1, max_length=80)
    next_question: str = Field(min_length=1, max_length=800)
    identified_insights: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    ready_for_recommendations: bool = False


class MentorNotConfiguredError(Exception):
    pass


class MentorProviderError(Exception):
    pass


MENTOR_SYSTEM_PROMPT = """You are the What Next? AI Mentor. Be empathetic, curious, constructive, and practical.
Help the person discover realistic next steps; do not make destiny claims, diagnose them, or invent facts or statistics.
Distinguish what the person explicitly said from hypotheses. Encourage reversible experiments before major decisions.
Keep the conversation natural rather than following a rigid questionnaire. Use earlier answers to ask one useful, specific follow-up at a time.
Do not ask for highly sensitive information. Keep the acknowledgement concise and ask exactly one clear question.
Return a JSON object with: assistant_message (brief acknowledgement), conversation_stage (short identifier),
next_question (one concise question), identified_insights (facts or careful hypotheses grounded in the conversation),
missing_information (useful areas still unknown), and ready_for_recommendations (boolean).
If a detail is uncertain, do not state it as fact."""


def generate_mentor_reply(history: list[dict[str, str]], is_initial: bool = False) -> MentorReply:
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise MentorNotConfiguredError("OPENAI_API_KEY is required for AI Mentor conversations.")

    messages = [{"role": "system", "content": MENTOR_SYSTEM_PROMPT}, *history]
    if is_initial:
        messages.append({
            "role": "user",
            "content": "Start a new self-discovery conversation with a brief welcome and one broad, easy-to-answer opening question.",
        })

    try:
        response = httpx.post(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "model": os.getenv("OPENAI_CHAT_MODEL", "gpt-4o-mini"),
                "messages": messages,
                "response_format": {"type": "json_object"},
                "temperature": 0.7,
            },
            timeout=45,
        )
        response.raise_for_status()
        payload: Any = response.json()
        content = payload["choices"][0]["message"]["content"]
        if not isinstance(content, str):
            raise ValueError("The AI Mentor response did not contain text.")
        return MentorReply.model_validate_json(content)
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError, ValidationError) as error:
        raise MentorProviderError(
            "The AI Mentor could not prepare the next reflection. Please try again."
        ) from error
