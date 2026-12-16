# Voice input

The discovery composer records audio with the browser's `MediaRecorder` API. Audio is held in memory only, uploaded for transcription, and then released; users review and edit the transcript before sending it as a chat message.

The backend exposes `POST /api/v1/speech/transcribe` and uses the `SpeechToTextProvider` interface. The default adapter calls OpenAI's audio transcription API. Configure `OPENAI_API_KEY` in the backend environment. Optionally set `OPENAI_TRANSCRIPTION_MODEL` (defaults to `gpt-4o-mini-transcribe`). Provider credentials are never sent to the browser.

The frontend uses `NEXT_PUBLIC_API_URL` for the backend origin and defaults to `http://localhost:8000`. If no provider key is configured, the endpoint responds with a clear configuration error and the user can continue typing.
