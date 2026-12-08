-- ============================================================================
-- NomadNow — Events, Participants & Event Group Chats
-- Run this once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  title text not null
    constraint event_title_length check (char_length(trim(title)) between 1 and 80),
  description text not null default ''
    constraint event_desc_length check (char_length(description) <= 600),
  location text not null
    constraint event_location_length check (char_length(trim(location)) between 1 and 80),
  starts_at timestamptz not null,
  image_url text,
  last_message_preview text,
  last_message_sender_name text,
  last_message_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.event_participants (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  notifications_muted boolean not null default false,
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.event_messages (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null
    constraint event_msg_body_check check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists idx_events_starts_at on public.events(starts_at asc);
create index if not exists idx_event_participants_user on public.event_participants(user_id);
create index if not exists idx_event_messages_event_created
  on public.event_messages(event_id, created_at asc);

-- Helper: check if current user attends a given event
create or replace function public.is_event_participant(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.event_participants
    where event_id = p_event_id and user_id = auth.uid()
  );
$$;

-- Trigger: automatically add event creator as the first participant
create or replace function public.auto_join_event_creator()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.event_participants (event_id, user_id)
  values (new.id, new.creator_id)
  on conflict (event_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_auto_join_event_creator on public.events;
create trigger trg_auto_join_event_creator
  after insert on public.events
  for each row execute function public.auto_join_event_creator();

-- Trigger: keep event last_message metadata synced for Chats list preview
create or replace function public.sync_event_last_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender_name text;
begin
  select display_name into v_sender_name
  from public.profiles
  where id = new.sender_id;

  update public.events
  set
    last_message_preview = left(new.body, 140),
    last_message_sender_name = coalesce(v_sender_name, ''),
    last_message_at = new.created_at
  where id = new.event_id;

  return new;
end;
$$;

drop trigger if exists trg_sync_event_last_message on public.event_messages;
create trigger trg_sync_event_last_message
  after insert on public.event_messages
  for each row execute function public.sync_event_last_message();

-- Grants
grant select, insert, update, delete on public.events to authenticated;
grant select, insert, update, delete on public.event_participants to authenticated;
grant select, insert on public.event_messages to authenticated;

-- RLS
alter table public.events enable row level security;
alter table public.event_participants enable row level security;
alter table public.event_messages enable row level security;

-- EVENTS policies
drop policy if exists "events_select_approved" on public.events;
create policy "events_select_approved"
  on public.events for select
  using (public.is_approved());

drop policy if exists "events_insert_approved" on public.events;
create policy "events_insert_approved"
  on public.events for insert
  with check (public.is_approved() and creator_id = auth.uid());

drop policy if exists "events_update_creator_or_admin" on public.events;
create policy "events_update_creator_or_admin"
  on public.events for update
  using (public.is_approved() and (creator_id = auth.uid() or public.is_admin()));

drop policy if exists "events_delete_creator_or_admin" on public.events;
create policy "events_delete_creator_or_admin"
  on public.events for delete
  using (public.is_approved() and (creator_id = auth.uid() or public.is_admin()));

-- EVENT_PARTICIPANTS policies
drop policy if exists "event_participants_select_approved" on public.event_participants;
create policy "event_participants_select_approved"
  on public.event_participants for select
  using (public.is_approved());

drop policy if exists "event_participants_insert_self" on public.event_participants;
create policy "event_participants_insert_self"
  on public.event_participants for insert
  with check (public.is_approved() and user_id = auth.uid());

drop policy if exists "event_participants_update_self" on public.event_participants;
create policy "event_participants_update_self"
  on public.event_participants for update
  using (public.is_approved() and user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "event_participants_delete_self" on public.event_participants;
create policy "event_participants_delete_self"
  on public.event_participants for delete
  using (public.is_approved() and user_id = auth.uid());

-- EVENT_MESSAGES policies (only current attendees can read & send)
drop policy if exists "event_messages_select_attendee" on public.event_messages;
create policy "event_messages_select_attendee"
  on public.event_messages for select
  using (public.is_approved() and public.is_event_participant(event_id));

drop policy if exists "event_messages_insert_attendee" on public.event_messages;
create policy "event_messages_insert_attendee"
  on public.event_messages for insert
  with check (
    public.is_approved()
    and sender_id = auth.uid()
    and public.is_event_participant(event_id)
  );

-- Storage bucket for optional event images
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'event-images',
  'event-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "event_images_public_read" on storage.objects;
create policy "event_images_public_read"
  on storage.objects for select
  using (bucket_id = 'event-images');

drop policy if exists "event_images_user_insert" on storage.objects;
create policy "event_images_user_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'event-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "event_images_user_delete" on storage.objects;
create policy "event_images_user_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'event-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Realtime publication
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'events'
  ) then
    alter publication supabase_realtime add table public.events;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'event_participants'
  ) then
    alter publication supabase_realtime add table public.event_participants;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'event_messages'
  ) then
    alter publication supabase_realtime add table public.event_messages;
  end if;
end $$;
