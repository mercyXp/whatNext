# Database Schema

Core entities include users, anonymous sessions, profiles, discovery sessions, messages, insights, opportunities, recommendations, saved opportunities, comparisons, action plans, milestones, and feedback.

`discovery_cards` stores each anonymous session's ordered mentor question and user answer. A card starts as `active` and becomes `completed` only after the answer and mentor response are saved. Its question ID supports safe retries; sequence number and timestamps preserve archive order. Session tokens are stored as SHA-256 hashes in `anonymous_sessions`, not as raw tokens.

`guidance_artifacts` stores the latest possibilities, comparison, pathway, and profile correction for an anonymous session. The payload is JSON. Relevance category and reason are columns on `discovery_cards`, added for archives created before that classifier existed.

Apply `001_initial.sql`, then `002_discovery_cards.sql`, then `003_guidance.sql` in Supabase. The FastAPI backend connects with the server-only `DATABASE_URL`; browser clients do not connect directly to Supabase. SQLite demos create the same tables on startup and do not need the SQL files.
