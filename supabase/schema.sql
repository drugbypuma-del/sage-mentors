-- ============================================================================
-- Sage Mentors — database schema
-- Paste this whole file into Supabase → SQL Editor → Run.
-- It is safe to run again: it only creates what is missing and resets policies.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Who is allowed in. Keep this list in sync with lib/team.ts.
-- ----------------------------------------------------------------------------
create or replace function public.is_team_member()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    lower(auth.jwt() ->> 'email') = any (array[
      'dario.scacciati@gmail.com',
      'endre.ferenc.voros@gmail.com',
      'toddhollowbist@gmail.com',
      'joleenhb@gmail.com'
    ]),
    false
  );
$$;

-- Dario (the Chief of Staff). The Chief of Staff space itself is shared with all 4 partners.
create or replace function public.is_chief()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(lower(auth.jwt() ->> 'email') = 'dario.scacciati@gmail.com', false);
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Tables
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null unique,
  full_name    text,
  avatar_url   text,
  last_read_at timestamptz not null default now(),   -- for "new messages" counts
  created_at   timestamptz not null default now()
);

create table if not exists public.messages (
  id           uuid primary key default gen_random_uuid(),
  channel      text not null check (channel in ('general', 'curriculum', 'operations', 'wins')),
  parent_id    uuid references public.messages (id) on delete cascade,  -- set = reply in a thread
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_email text not null default lower(auth.jwt() ->> 'email'),
  body         text not null default '',
  attachments  jsonb not null default '[]'::jsonb,  -- files in the private "chat-files" storage bucket
  created_at   timestamptz not null default now()
);
-- Chat attachments (added later; safe to re-run on an existing database).
-- Each item: { "path": "<user id>/<random id>/<file name>", "name": ..., "size": <bytes>, "type": <mime type> }.
alter table public.messages add column if not exists attachments jsonb not null default '[]'::jsonb;
alter table public.messages alter column body set default '';
-- A message needs some text, or at least one attachment (up to 5).
alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages add constraint messages_body_check check (
  char_length(body) <= 4000
  and (
    char_length(body) >= 1
    or case when jsonb_typeof(attachments) = 'array' then jsonb_array_length(attachments) >= 1 else false end
  )
);
alter table public.messages drop constraint if exists messages_attachments_check;
alter table public.messages add constraint messages_attachments_check check (
  case when jsonb_typeof(attachments) = 'array' then jsonb_array_length(attachments) <= 5 else false end
);
create index if not exists messages_channel_created_idx on public.messages (channel, created_at desc);
create index if not exists messages_parent_idx on public.messages (parent_id);

create table if not exists public.tasks (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 1 and 300),
  notes        text,
  assignee     text check (assignee in ('Dario', 'Endre', 'Todd', 'Joleen', 'Everyone')),
  status       text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  due_date     date,
  source       text not null default 'manual' check (source in ('manual', 'meeting', 'ai', 'chief')),
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists tasks_status_idx on public.tasks (status, due_date);
-- Upgrade older installs: one shared task can be assigned to 'Everyone'.
alter table public.tasks drop constraint if exists tasks_assignee_check;
alter table public.tasks add constraint tasks_assignee_check
  check (assignee in ('Dario', 'Endre', 'Todd', 'Joleen', 'Everyone'));

create table if not exists public.pinned_files (
  id            uuid primary key default gen_random_uuid(),
  label         text not null check (char_length(label) between 1 and 200),
  url           text not null check (url ~* '^https?://'),
  kind          text not null default 'link' check (kind in ('doc', 'sheet', 'slides', 'folder', 'pdf', 'link')),
  approved      boolean not null default false,
  drive_file_id text,
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now()
);

create table if not exists public.meeting_notes (
  id         uuid primary key default gen_random_uuid(),
  title      text not null default 'Team meeting',
  body       text not null default '',
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Chief of Staff (managed by Dario, shared with all 4 partners) --------------
create table if not exists public.cos_priorities (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day        date not null default current_date,
  slot       smallint not null check (slot between 1 and 3),   -- hard limit: 3 per day
  title      text not null default '',
  done       boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by_name text,                                        -- who last changed it
  unique (day, slot)                                           -- one shared Top 3 per day
);

create table if not exists public.cos_notes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('brain_dump', 'organized', 'checkin', 'pulse')),
  partner    text check (partner is null or partner in ('Endre', 'Todd', 'Joleen')),
  status     text check (status is null or status in ('on_track', 'needs_help', 'waiting')),
  body       text not null default '',
  next_step  text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cos_notes_kind_idx on public.cos_notes (user_id, kind, created_at desc);

-- Upgrade older installs: who-did-what columns, and one shared Top 3 per day.
alter table public.cos_priorities add column if not exists updated_by_name text;
alter table public.cos_notes      add column if not exists author_name     text;
alter table public.cos_notes      add column if not exists updated_by_name text;
alter table public.cos_priorities drop constraint if exists cos_priorities_user_id_day_slot_key;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'cos_priorities_day_slot_key') then
    alter table public.cos_priorities add constraint cos_priorities_day_slot_key unique (day, slot);
  end if;
end;
$$;
create index if not exists cos_notes_kind_created_idx on public.cos_notes (kind, created_at desc);

-- Allow the AI "Daily Pulse" summaries to be saved alongside other Chief of Staff notes.
alter table public.cos_notes drop constraint if exists cos_notes_kind_check;
alter table public.cos_notes add constraint cos_notes_kind_check
  check (kind in ('brain_dump', 'organized', 'checkin', 'pulse'));

-- Decision Log: locked company decisions. Anyone on the team can log one; entries
-- are never edited (only the person who logged one can remove it, e.g. a typo).
create table if not exists public.cos_decisions (
  id              uuid primary key default gen_random_uuid(),
  title           text not null check (char_length(title) between 1 and 300),
  details         text,
  decided_by_name text,
  created_by      text not null default lower(auth.jwt() ->> 'email'),   -- logger's email
  created_at      timestamptz not null default now()
);
create index if not exists cos_decisions_created_idx on public.cos_decisions (created_at desc);

-- Ask AI research threads ------------------------------------------------------
-- 'personal' threads are visible only to their creator; 'team' threads to all 4.
create table if not exists public.ai_threads (
  id              uuid primary key default gen_random_uuid(),
  title           text not null default 'New chat',
  visibility      text not null default 'personal' check (visibility in ('personal', 'team')),
  created_by      text not null default lower(auth.jwt() ->> 'email'),   -- creator's email
  created_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists ai_threads_updated_idx on public.ai_threads (updated_at desc);

create table if not exists public.ai_messages (
  id          uuid primary key default gen_random_uuid(),
  thread_id   uuid not null references public.ai_threads (id) on delete cascade,
  role        text not null check (role in ('user', 'assistant')),
  content     text not null,
  model_label text,
  sender_name text,
  created_at  timestamptz not null default now()
);
create index if not exists ai_messages_thread_idx on public.ai_messages (thread_id, created_at);

-- Web push: one row per phone/browser that turned on notifications (bell in the header).
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_email text not null default lower(auth.jwt() ->> 'email'),
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_email_idx on public.push_subscriptions (user_email);

-- Push cooldowns: stops repeat alerts (e.g. one "video call started" per room every 5 minutes).
create table if not exists public.push_cooldowns (
  key          text primary key,
  last_sent_at timestamptz not null default now()
);

-- Google refresh tokens: one per partner, so Shared Files stays connected to Drive.
-- Only the owner can read or change their own row.
create table if not exists public.google_tokens (
  user_email    text primary key default lower(auth.jwt() ->> 'email'),
  refresh_token text not null,
  updated_at    timestamptz not null default now()
);

-- Shared calendar: events any partner schedules. Google Calendar sends the real invites
-- from the creator's Gmail; this table is the team's own list of what's coming up.
create table if not exists public.calendar_events (
  id               uuid primary key default gen_random_uuid(),
  title            text not null check (char_length(title) between 1 and 200),
  description      text,
  start_time       timestamptz not null,
  end_time         timestamptz not null check (end_time > start_time),
  location_or_link text,
  created_by       text not null default lower(auth.jwt() ->> 'email'),   -- creator's email
  created_by_name  text,
  attendee_emails  text[] not null default '{}',
  google_event_id  text,
  google_event_url text,
  created_at       timestamptz not null default now()
);
create index if not exists calendar_events_start_idx on public.calendar_events (start_time);

-- updated_at triggers
drop trigger if exists ai_threads_updated_at on public.ai_threads;
create trigger ai_threads_updated_at before update on public.ai_threads
  for each row execute function public.set_updated_at();
drop trigger if exists tasks_updated_at on public.tasks;
create trigger tasks_updated_at before update on public.tasks
  for each row execute function public.set_updated_at();
drop trigger if exists meeting_notes_updated_at on public.meeting_notes;
create trigger meeting_notes_updated_at before update on public.meeting_notes
  for each row execute function public.set_updated_at();
drop trigger if exists cos_priorities_updated_at on public.cos_priorities;
create trigger cos_priorities_updated_at before update on public.cos_priorities
  for each row execute function public.set_updated_at();
drop trigger if exists cos_notes_updated_at on public.cos_notes;
create trigger cos_notes_updated_at before update on public.cos_notes
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Row-Level Security
-- ----------------------------------------------------------------------------
alter table public.profiles       enable row level security;
alter table public.messages       enable row level security;
alter table public.tasks          enable row level security;
alter table public.pinned_files   enable row level security;
alter table public.meeting_notes  enable row level security;
alter table public.cos_priorities enable row level security;
alter table public.cos_notes      enable row level security;
alter table public.ai_threads     enable row level security;
alter table public.ai_messages    enable row level security;
alter table public.cos_decisions  enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_cooldowns     enable row level security;
alter table public.google_tokens      enable row level security;
alter table public.calendar_events    enable row level security;

-- Nobody signed out sees anything.
revoke all on public.profiles, public.messages, public.tasks, public.pinned_files,
  public.meeting_notes, public.cos_priorities, public.cos_notes,
  public.ai_threads, public.ai_messages, public.cos_decisions, public.push_subscriptions, public.push_cooldowns, public.google_tokens, public.calendar_events from anon;
grant select, insert, update, delete on public.profiles, public.messages, public.tasks,
  public.pinned_files, public.meeting_notes, public.cos_priorities, public.cos_notes,
  public.ai_threads, public.ai_messages to authenticated;
-- Decisions are locked once logged: no update grant.
revoke update on public.cos_decisions from authenticated;
grant select, insert, delete on public.cos_decisions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update on public.push_cooldowns to authenticated;
grant select, insert, update, delete on public.google_tokens to authenticated;
grant select, insert, update, delete on public.calendar_events to authenticated;

-- profiles: team can see each other; you can only write your own row.
drop policy if exists "team reads profiles" on public.profiles;
create policy "team reads profiles" on public.profiles
  for select to authenticated using (public.is_team_member());
drop policy if exists "member creates own profile" on public.profiles;
create policy "member creates own profile" on public.profiles
  for insert to authenticated with check (public.is_team_member() and id = auth.uid());
drop policy if exists "member updates own profile" on public.profiles;
create policy "member updates own profile" on public.profiles
  for update to authenticated
  using (public.is_team_member() and id = auth.uid())
  with check (public.is_team_member() and id = auth.uid());

-- messages: team reads all; you post as yourself; you edit/delete only your own.
drop policy if exists "team reads messages" on public.messages;
create policy "team reads messages" on public.messages
  for select to authenticated using (public.is_team_member());
drop policy if exists "member posts as self" on public.messages;
create policy "member posts as self" on public.messages
  for insert to authenticated
  with check (
    public.is_team_member()
    and user_id = auth.uid()
    and author_email = lower(auth.jwt() ->> 'email')
  );
drop policy if exists "member edits own messages" on public.messages;
create policy "member edits own messages" on public.messages
  for update to authenticated
  using (public.is_team_member() and user_id = auth.uid())
  with check (public.is_team_member() and user_id = auth.uid());
drop policy if exists "member deletes own messages" on public.messages;
create policy "member deletes own messages" on public.messages
  for delete to authenticated using (public.is_team_member() and user_id = auth.uid());

-- tasks, pinned_files, meeting_notes: shared by the whole team.
drop policy if exists "team manages tasks" on public.tasks;
create policy "team manages tasks" on public.tasks
  for all to authenticated using (public.is_team_member()) with check (public.is_team_member());

drop policy if exists "team manages pinned files" on public.pinned_files;
create policy "team manages pinned files" on public.pinned_files
  for all to authenticated using (public.is_team_member()) with check (public.is_team_member());

drop policy if exists "team manages meeting notes" on public.meeting_notes;
create policy "team manages meeting notes" on public.meeting_notes
  for all to authenticated using (public.is_team_member()) with check (public.is_team_member());

-- Chief of Staff: Dario manages it, but all 4 partners can read and step in to
-- add or update items (business continuity). Rows record who wrote or changed them.
drop policy if exists "chief owns priorities" on public.cos_priorities;
drop policy if exists "team shares chief of staff priorities" on public.cos_priorities;
create policy "team shares chief of staff priorities" on public.cos_priorities
  for all to authenticated
  using (public.is_team_member())
  with check (public.is_team_member());

drop policy if exists "chief owns notes" on public.cos_notes;
drop policy if exists "team shares chief of staff notes" on public.cos_notes;
create policy "team shares chief of staff notes" on public.cos_notes
  for all to authenticated
  using (public.is_team_member())
  with check (public.is_team_member());

-- Decision Log: the whole team reads and logs; only the logger can remove their own entry.
drop policy if exists "team reads decisions" on public.cos_decisions;
create policy "team reads decisions" on public.cos_decisions
  for select to authenticated using (public.is_team_member());
drop policy if exists "team logs decisions" on public.cos_decisions;
create policy "team logs decisions" on public.cos_decisions
  for insert to authenticated
  with check (public.is_team_member() and created_by = lower(auth.jwt() ->> 'email'));
drop policy if exists "remove own decisions" on public.cos_decisions;
create policy "remove own decisions" on public.cos_decisions
  for delete to authenticated
  using (public.is_team_member() and created_by = lower(auth.jwt() ->> 'email'));

-- Ask AI threads: shared threads for the team, personal threads for their creator only.
drop policy if exists "see shared or own ai threads" on public.ai_threads;
create policy "see shared or own ai threads" on public.ai_threads
  for select to authenticated
  using (public.is_team_member() and (visibility = 'team' or created_by = lower(auth.jwt() ->> 'email')));
drop policy if exists "start own ai threads" on public.ai_threads;
create policy "start own ai threads" on public.ai_threads
  for insert to authenticated
  with check (public.is_team_member() and created_by = lower(auth.jwt() ->> 'email'));
drop policy if exists "update visible ai threads" on public.ai_threads;
create policy "update visible ai threads" on public.ai_threads
  for update to authenticated
  using (public.is_team_member() and (visibility = 'team' or created_by = lower(auth.jwt() ->> 'email')))
  with check (public.is_team_member() and (visibility = 'team' or created_by = lower(auth.jwt() ->> 'email')));
drop policy if exists "delete own ai threads" on public.ai_threads;
create policy "delete own ai threads" on public.ai_threads
  for delete to authenticated
  using (public.is_team_member() and created_by = lower(auth.jwt() ->> 'email'));

-- Messages follow their thread: you can read/add to any thread you can see.
drop policy if exists "read messages in visible ai threads" on public.ai_messages;
create policy "read messages in visible ai threads" on public.ai_messages
  for select to authenticated
  using (public.is_team_member() and exists (select 1 from public.ai_threads t where t.id = thread_id));
drop policy if exists "add messages to visible ai threads" on public.ai_messages;
create policy "add messages to visible ai threads" on public.ai_messages
  for insert to authenticated
  with check (public.is_team_member() and exists (select 1 from public.ai_threads t where t.id = thread_id));
drop policy if exists "delete messages in own ai threads" on public.ai_messages;
create policy "delete messages in own ai threads" on public.ai_messages
  for delete to authenticated
  using (
    public.is_team_member()
    and exists (
      select 1 from public.ai_threads t
      where t.id = thread_id and t.created_by = lower(auth.jwt() ->> 'email')
    )
  );

-- Push subscriptions: you save devices as yourself; any partner can read them to
-- send a push to teammates, and remove ones the push service says are gone.
drop policy if exists "team reads push subscriptions" on public.push_subscriptions;
create policy "team reads push subscriptions" on public.push_subscriptions
  for select to authenticated using (public.is_team_member());
drop policy if exists "member saves own push subscription" on public.push_subscriptions;
create policy "member saves own push subscription" on public.push_subscriptions
  for insert to authenticated
  with check (public.is_team_member() and user_email = lower(auth.jwt() ->> 'email'));
drop policy if exists "member updates push subscription" on public.push_subscriptions;
create policy "member updates push subscription" on public.push_subscriptions
  for update to authenticated
  using (public.is_team_member())
  with check (public.is_team_member() and user_email = lower(auth.jwt() ->> 'email'));
drop policy if exists "team removes push subscriptions" on public.push_subscriptions;
create policy "team removes push subscriptions" on public.push_subscriptions
  for delete to authenticated using (public.is_team_member());

drop policy if exists "team manages push cooldowns" on public.push_cooldowns;
create policy "team manages push cooldowns" on public.push_cooldowns
  for all to authenticated using (public.is_team_member()) with check (public.is_team_member());

drop policy if exists "own google token" on public.google_tokens;
create policy "own google token" on public.google_tokens
  for all to authenticated
  using (public.is_team_member() and user_email = lower(auth.jwt() ->> 'email'))
  with check (public.is_team_member() and user_email = lower(auth.jwt() ->> 'email'));

-- Calendar: all 4 partners see every event and can schedule as themselves;
-- only the creator can change (e.g. save the Google event id) or remove their event.
drop policy if exists "team reads calendar events" on public.calendar_events;
create policy "team reads calendar events" on public.calendar_events
  for select to authenticated using (public.is_team_member());
drop policy if exists "team creates calendar events" on public.calendar_events;
create policy "team creates calendar events" on public.calendar_events
  for insert to authenticated
  with check (public.is_team_member() and created_by = lower(auth.jwt() ->> 'email'));
drop policy if exists "creator updates calendar events" on public.calendar_events;
create policy "creator updates calendar events" on public.calendar_events
  for update to authenticated
  using (public.is_team_member() and created_by = lower(auth.jwt() ->> 'email'))
  with check (public.is_team_member() and created_by = lower(auth.jwt() ->> 'email'));
drop policy if exists "creator deletes calendar events" on public.calendar_events;
create policy "creator deletes calendar events" on public.calendar_events
  for delete to authenticated
  using (public.is_team_member() and created_by = lower(auth.jwt() ->> 'email'));

-- ----------------------------------------------------------------------------
-- Realtime: live updates for team tables.
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['messages', 'tasks', 'pinned_files', 'meeting_notes', 'ai_threads', 'ai_messages', 'calendar_events'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- Chat attachments: a PRIVATE storage bucket only the 4 team members can reach.
-- Files are never public. The app shows them through short-lived signed links
-- (valid 1 hour), created only for a signed-in team member.
-- Limit: 25 MB per file. Only documents, PDFs, images and plain text/CSV.
-- Keep the size and file types in sync with lib/attachments.ts.
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-files',
  'chat-files',
  false,
  26214400,  -- 25 MB
  array[
    'application/pdf',
    'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif',
    'text/plain', 'text/csv',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/rtf',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.oasis.opendocument.presentation'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Team members can open every chat file.
drop policy if exists "team reads chat files" on storage.objects;
create policy "team reads chat files" on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-files' and public.is_team_member());
-- You can only upload into your own folder (the first folder is your user id).
drop policy if exists "member uploads own chat files" on storage.objects;
create policy "member uploads own chat files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-files'
    and public.is_team_member()
    and (storage.foldername(name))[1] = auth.uid()::text
  );
-- You can only remove files you uploaded (used when you delete your message).
drop policy if exists "member deletes own chat files" on storage.objects;
create policy "member deletes own chat files" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'chat-files'
    and public.is_team_member()
    and (storage.foldername(name))[1] = auth.uid()::text
  );
