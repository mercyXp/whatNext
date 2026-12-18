import os
from typing import Any

import httpx
from pydantic import BaseModel, Field, ValidationError

from app.ai.constitution import constitution_prompt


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


MENTOR_SYSTEM_PROMPT = constitution_prompt()


def generate_mentor_reply(
    history: list[dict[str, str]],
    is_initial: bool = False,
    guidance_note: str | None = None,
) -> MentorReply:
    api_key = (os.getenv("OPENAI_API_KEY") or "").strip()
    if not api_key:
        raise MentorNotConfiguredError(
            "No hosted model is configured. The on-device mentor can continue this conversation."
        )

    system_prompt = MENTOR_SYSTEM_PROMPT
    if guidance_note:
        system_prompt = f"{system_prompt}\n\nTurn guidance:\n{guidance_note}"
    messages = [{"role": "system", "content": system_prompt}, *history]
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
