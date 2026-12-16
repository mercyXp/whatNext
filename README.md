# What Next

What Next is an Africa-first, AI-powered life and opportunity discovery platform. The initial MVP supports anonymous discovery conversations, structured profiles, possibility exploration, comparisons, and action plans.

## Structure

- `frontend/` - Next.js, React, TypeScript, and Tailwind interface
- `backend/` - FastAPI application and AI orchestration modules
- `database/` - PostgreSQL schema and seed data
- `docs/` - product and architecture documentation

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
