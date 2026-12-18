alter table discovery_cards add column if not exists relevance_category text;
alter table discovery_cards add column if not exists relevance_reason text;

create table if not exists guidance_artifacts (
  id uuid primary key default gen_random_uuid(),
  anonymous_session_id uuid not null references anonymous_sessions(id) on delete cascade,
  kind text not null check (kind in ('possibilities', 'comparison', 'pathway', 'profile_note')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists ix_guidance_artifacts_session_kind
  on guidance_artifacts (anonymous_session_id, kind);

alter table guidance_artifacts enable row level security;
