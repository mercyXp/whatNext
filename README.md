# What Next

What Next is an Africa-first, AI-powered life and opportunity discovery platform. The initial MVP supports anonymous discovery conversations, structured profiles, possibility exploration, comparisons, and action plans.

## Structure

- `frontend/` - Next.js, React, TypeScript, and Tailwind interface
- `backend/` - FastAPI application and AI orchestration modules
- `database/` - PostgreSQL schema and seed data
- `docs/` - product and architecture documentation

## Environment setup

Copy the examples before running the apps:

```bash
cp frontend/.env.example frontend/.env.local
cp backend/.env.example backend/.env
```

`NEXT_PUBLIC_API_URL` points the frontend to the FastAPI server. Set `DATABASE_URL` to the PostgreSQL URI from Supabase; the example uses the SQLAlchemy `postgresql+psycopg` driver. `OPENAI_API_KEY` powers AI Mentor questions and optional batch transcription; `OPENAI_CHAT_MODEL` defaults to `gpt-4o-mini`. `ELEVENLABS_API_KEY` is optional and enables realtime transcription. Keep real credentials only in your ignored `.env` files.

For a new Supabase project, run `database/schema/001_initial.sql` and then `database/schema/002_discovery_cards.sql` in the Supabase SQL Editor before starting discovery. The second migration adds persisted, ordered question-and-answer cards.

## Run the frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

## Run the backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

The API documentation is available at `http://localhost:8000/docs`.
