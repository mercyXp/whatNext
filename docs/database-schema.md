# Database Schema

Core entities include users, anonymous sessions, profiles, discovery sessions, messages, insights, opportunities, recommendations, saved opportunities, comparisons, action plans, milestones, and feedback.

`discovery_cards` stores each anonymous session's ordered mentor question and user answer. A card starts as `active` and becomes `completed` only after the answer and mentor response are saved. Its question ID supports safe retries; sequence number and timestamps preserve archive order. Session tokens are stored as SHA-256 hashes in `anonymous_sessions`, not as raw tokens.

Apply `001_initial.sql` followed by `002_discovery_cards.sql` in Supabase. The FastAPI backend connects with the server-only `DATABASE_URL`; browser clients do not connect directly to Supabase.
