create extension if not exists "pgcrypto";

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  onboarding_completed boolean not null default false
);

create table if not exists anonymous_sessions (
  id uuid primary key default gen_random_uuid(),
  session_token_hash text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  status text not null default 'active'
);

create table if not exists user_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete cascade,
  anonymous_session_id uuid references anonymous_sessions(id) on delete set null,
  life_stage text,
  country text,
  location text,
  education_level text,
  current_occupation text,
  current_situation text,
  financial_constraints jsonb not null default '{}'::jsonb,
  available_resources jsonb not null default '{}'::jsonb,
  aspirations jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profile_owner check (
    (user_id is not null and anonymous_session_id is null)
    or (user_id is null and anonymous_session_id is not null)
  )
);
