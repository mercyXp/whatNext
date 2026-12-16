# Voice input

The discovery composer streams live audio to ElevenLabs Scribe v3 Live when `ELEVENLABS_API_KEY` is configured. Partial and committed transcripts appear in the composer while the user speaks. The backend issues a short-lived, single-use realtime token and never exposes the ElevenLabs API key to the browser.

Set `ELEVENLABS_API_KEY` in the backend environment to enable live transcription. The backend exposes `POST /api/v1/speech/realtime-token` for the token.

When ElevenLabs is unavailable or not configured, the composer falls back to browser `MediaRecorder` audio. That audio is held in memory only, uploaded to `POST /api/v1/speech/transcribe`, and released after transcription. The batch adapter uses OpenAI: configure `OPENAI_API_KEY` and optionally set `OPENAI_TRANSCRIPTION_MODEL` (defaults to `gpt-4o-mini-transcribe`).

The frontend uses `NEXT_PUBLIC_API_URL` for the backend origin and defaults to `http://localhost:8000`. If no provider key is configured, the endpoint responds with a clear configuration error and the user can continue typing.
