create extension if not exists vector with schema extensions;

-- Knowledge Base chunks
create table kb_chunks (
  id bigint generated always as identity primary key,
  heading text not null,
  content text not null,
  embedding extensions.vector(768) not null,
  fts tsvector generated always as (to_tsvector('english', heading || ' ' || content)) stored
);

create table conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text,
  created_at timestamptz not null default now()
);

create table messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references conversations(id) on delete cascade,
  role text not null check (role in ('user','model')),
  content text not null,
  category text,
  created_at timestamptz not null default now()
);

-- tokens and cost for each stage of a query
create table usage_logs (
  id bigint generated always as identity primary key,
  message_id bigint not null references messages(id) on delete cascade,
  stage text not null,
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric(12,8) not null default 0
);

create table feedback (
  message_id bigint primary key references messages(id) on delete cascade,
  rating text not null check (rating in ('happy','neutral','not_happy')),
  source text not null check (source in ('human','ai'))
);

create table kb_gaps (
  id bigint generated always as identity primary key,
  question text not null,
  created_at timestamptz not null default now()
);

-- only the server (secret key) reads and writes; browsers get nothing
alter table kb_chunks enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table usage_logs enable row level security;
alter table feedback enable row level security;
alter table kb_gaps enable row level security;

-- vector + keyword search, merged with reciprocal rank fusion
create or replace function hybrid_search(
  query_text text,
  query_embedding extensions.vector(768),
  match_count int default 4
)
returns table (id bigint, heading text, content text, score double precision)
language sql stable
set search_path = public, extensions
as $$
  with semantic as (
    select k.id, row_number() over (order by k.embedding <=> query_embedding) as r
    from kb_chunks k
    order by k.embedding <=> query_embedding
    limit 10
  ),
  keyword as (
    select k.id, row_number() over (order by ts_rank_cd(k.fts, q) desc) as r
    from kb_chunks k,
         websearch_to_tsquery('english', query_text) q
    where k.fts @@ q
    limit 10
  )
  select k.id, k.heading, k.content,
         coalesce(1.0 / (60 + s.r), 0)::double precision
       + coalesce(1.0 / (60 + w.r), 0)::double precision as score
  from kb_chunks k
  left join semantic s on s.id = k.id
  left join keyword w on w.id = k.id
  where s.id is not null or w.id is not null
  order by score desc
  limit match_count;
$$;

revoke execute on function hybrid_search from public, anon, authenticated;
grant execute on function hybrid_search to service_role;

-- let the server key use these tables, whatever the project's default setting is
grant usage on schema public to service_role;
grant select, insert, update, delete on
  kb_chunks, conversations, messages, usage_logs, feedback, kb_gaps
  to service_role;
