create table if not exists discovery_cards (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null unique default gen_random_uuid(),
  anonymous_session_id uuid not null references anonymous_sessions(id) on delete cascade,
  sequence_number integer not null check (sequence_number > 0),
  question text not null,
  lead_in text not null default '',
  answer text,
  mentor_response text,
  conversation_stage text,
  identified_insights jsonb not null default '[]'::jsonb,
  missing_information jsonb not null default '[]'::jsonb,
  ready_for_recommendations boolean not null default false,
  status text not null default 'active' check (status in ('active', 'completed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (anonymous_session_id, sequence_number),
  check (
    (status = 'active' and answer is null and completed_at is null)
    or (status = 'completed' and answer is not null and completed_at is not null)
  )
);

create unique index if not exists uq_discovery_cards_one_active_per_session
  on discovery_cards (anonymous_session_id)
  where status = 'active';

alter table anonymous_sessions enable row level security;
alter table discovery_cards enable row level security;
