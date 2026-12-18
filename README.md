# What Next?

What Next? is an AI mentor for life, career, education, and opportunity decisions. It is not a general chatbot. A person can discover directions they had not considered, compare them against their real circumstances, and leave with a small pathway they can start this week.

You can type, or speak and hear the reply. The app runs without a paid model key.

## The three questions

1. **What is possible?** Careers, study, entrepreneurship, and personal development, offered as hypotheses rather than vacancies.
2. **What makes sense for me?** A comparison of entry effort, skills, time, money, and risk. Staying where you are can still be the right answer.
3. **What comes next?** A pathway with a skill, a project, sources you can recheck, and a first step.

## How the mentor decides what to answer

Every turn is classified with the conversation so far, not with a keyword blocklist.

- **Directly relevant.** Decisions about work, study, income, or direction. The mentor explores context, trade-offs, and one useful next question.
- **Adjacent.** Learning a skill, a CV, interview practice, a portfolio, or business basics. "Teach me JavaScript" after a software-engineering conversation stays in scope and is helped as a practical step, not refused and not turned into a lecture. The same request is not falsely tied to an unrelated story.
- **Unrelated.** Weather, jokes, trivia, or a full writing task. Simple facts are answered briefly, without invented details, then the mentor invites a real decision. Larger unrelated tasks are declined politely.
- **Safety, separately.** Distress, danger, or crisis is never brushed off as out of scope. The mentor points to local emergency help and the [IASP resource directory](https://www.iasp.info/suicidalthoughts/), and does not pivot into careers.

The same policy is in the hosted-model prompt and in the on-device mentor. Directions come from a reviewed catalog. The product does not invent scholarships, salaries, licences, or job openings. Where a fact would have to be current, the copy tells you to verify it.

## Architecture

- `frontend/` — Next.js, React, and TypeScript. Discovery, the three-question workspace, and browser speech.
- `backend/` — FastAPI. Session archive, relevance classification, on-device mentor, optional OpenAI wording, and grounded possibilities, comparisons, and pathways.
- `database/` — PostgreSQL schema for Supabase. Local demos use SQLite and create tables on startup.
- `docs/` — product behavior, voice, and schema notes.

Browser speech uses the Web Speech API (`SpeechRecognition` and `speechSynthesis`) when the browser has it. Audio from that path is not uploaded to What Next. If the browser cannot listen, the composer falls back to ElevenLabs realtime transcription when `ELEVENLABS_API_KEY` is set, then to a short upload transcribed with OpenAI when `OPENAI_API_KEY` is set. Spoken replies strip markdown so symbols are not read aloud. Microphone listening, an interim transcript, a speak-replies toggle, hands-free continuation, and a play/stop control on mentor messages are all in the discovery composer.

## Run it locally

From the repository root:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local

cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000

cd ../frontend
npm install
npm run dev
```

Open `http://localhost:3000`. The API docs are at `http://localhost:8000/docs`.

The example backend environment uses SQLite (`sqlite:///./whatnext.db` inside `backend/`). No Supabase project and no API key are required for the demo. `GET /api/v1/health` reports `"mentor": "local"` in that mode.

### Environment variables

| Name | Where | Required | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | backend | yes | SQLite for a local demo, or `postgresql+psycopg://…` for Supabase/Postgres |
| `OPENAI_API_KEY` | backend | no | Hosted mentor wording and fallback batch transcription |
| `OPENAI_CHAT_MODEL` | backend | no | Defaults to `gpt-4o-mini` |
| `OPENAI_TRANSCRIPTION_MODEL` | backend | no | Defaults to `gpt-4o-mini-transcribe` |
| `ELEVENLABS_API_KEY` | backend | no | Realtime transcription when the browser has no Web Speech API |
| `CORS_ORIGINS` | backend | no | Comma-separated browser origins. Defaults to localhost on port 3000 |
| `NEXT_PUBLIC_API_URL` | frontend | yes | FastAPI origin. Defaults to `http://localhost:8000` in code; set it in `.env.local` |

For a new Supabase project, run `database/schema/001_initial.sql`, then `002_discovery_cards.sql`, then `003_guidance.sql` in the SQL editor. Startup also creates any missing tables from the SQLAlchemy models.

Keep real keys only in the ignored `.env` files.

## Demo script

1. Open the landing page and choose **Begin your discovery**. No account is required.
2. Answer as someone finishing school, or someone in a job they are unsure about. Type, or use the microphone in Chrome or Edge. Turn on **Speak replies** to hear the mentor. **Hands-free** continues listening after each spoken reply.
3. Ask **Teach me JavaScript** after mentioning software. The mentor should help you start, name MDN and freeCodeCamp, and not invent a job or a salary.
4. Ask **What's the weather?** The reply should refuse to guess the forecast and invite a real decision.
5. If you need to show the safety policy, a message about wanting to die should offer care and the IASP directory, not a career question. Do not use a real person in distress for this.
6. Choose **See what is possible**, compare two directions, and build a pathway. Open **Workspace** to correct the profile. The correction is included in later mentor turns.

## Checks

```bash
cd backend && python -m unittest discover -s tests -v
cd frontend && npm test && npm run lint && npm run build
```

## What this is not

What Next? does not give medical, legal, or financial advice, and it is not an emergency service. Possibilities are starting points. Confirm programmes, fees, licences, and jobs with the organisation that actually offers them.
