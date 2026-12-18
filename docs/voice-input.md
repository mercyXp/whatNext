# Voice input and spoken replies

People who prefer not to type can speak to What Next? and hear the mentor.

## Preferred path

The composer uses the browser Web Speech API when `SpeechRecognition` or `webkitSpeechRecognition` exists (Chrome and Edge). Interim transcripts appear in the response field while listening, with a visible listening state. `speechSynthesis` speaks mentor prompts. Markdown is stripped before it is spoken, so asterisks, headings, and raw URLs are not read aloud.

Two optional controls sit with the microphone:

- **Speak replies** speaks each new mentor prompt.
- **Hands-free** submits after a short pause and listens again after the reply. Headphones reduce the chance of the microphone hearing the speaker.

Use the per-message **Play / Stop** control to hear one prompt, archive note, possibility, or pathway without turning speak-replies on.

Browser speech audio is not uploaded to the What Next server. The browser's own speech service may still process it. That service is not under this app's control.

## Fallbacks

If the browser cannot listen, the composer requests `POST /api/v1/speech/realtime-token`. When `ELEVENLABS_API_KEY` is set, the backend returns a short-lived single-use token and the browser streams audio to ElevenLabs Scribe. The API key stays on the server.

If that is not configured, the composer records with `MediaRecorder`, uploads the clip to `POST /api/v1/speech/transcribe`, and drops it after transcription. Batch transcription uses OpenAI when `OPENAI_API_KEY` is set (`OPENAI_TRANSCRIPTION_MODEL`, default `gpt-4o-mini-transcribe`).

If none of these are available, the composer says so and the person keeps typing.

`NEXT_PUBLIC_API_URL` is the backend origin and defaults to `http://localhost:8000`.
