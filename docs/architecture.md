# What Next Architecture

The frontend is a responsive Next.js application. Discovery, the workspace, and browser speech live there. The backend is a FastAPI service with four cooperating pieces:

- a context-aware relevance classifier, with safety handled before relevance
- an on-device mentor that implements the constitution without a model key, plus an optional OpenAI wording path
- a reviewed direction catalog that builds possibilities, comparisons, and pathways without inventing vacancies, scholarships, or salaries
- an anonymous discovery archive

PostgreSQL can store the archive when `DATABASE_URL` points at Supabase or another Postgres database. Local demos use SQLite; the API creates missing tables on startup. Apply `database/schema/001_initial.sql`, `002_discovery_cards.sql`, and `003_guidance.sql` for a fresh Supabase project. The browser never connects to the database. It calls the API with `NEXT_PUBLIC_API_URL` and sends the anonymous session token in `X-Session-Token`. The database stores only the token's SHA-256 hash.
