import os
from typing import Protocol

import httpx


class SpeechToTextProvider(Protocol):
    async def transcribe(self, audio: bytes, filename: str, content_type: str) -> str: ...


class OpenAISpeechToTextProvider:
    def __init__(self, api_key: str, model: str = "gpt-4o-mini-transcribe") -> None:
        self.api_key = api_key
        self.model = model

    async def transcribe(self, audio: bytes, filename: str, content_type: str) -> str:
        async with httpx.AsyncClient(timeout=90) as client:
            response = await client.post(
                "https://api.openai.com/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                data={"model": self.model},
                files={"file": (filename, audio, content_type)},
            )
        response.raise_for_status()
        transcript = response.json().get("text")
        if not isinstance(transcript, str) or not transcript.strip():
            raise ValueError("The transcription provider returned no text")
        return transcript.strip()


def get_speech_to_text_provider() -> SpeechToTextProvider | None:
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        return None
    return OpenAISpeechToTextProvider(
        api_key=api_key,
        model=os.getenv("OPENAI_TRANSCRIPTION_MODEL", "gpt-4o-mini-transcribe"),
    )
