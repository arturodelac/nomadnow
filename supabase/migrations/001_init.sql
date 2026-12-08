-- ============================================================================
-- NomadNow — Initial Supabase Schema, RLS Policies, Triggers & RPCs
-- Run this entire script once in Supabase Dashboard -> SQL Editor.
-- Also disable "Confirm email" in Authentication -> Providers -> Email
-- so residents can sign up with username + password only.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique
    constraint username_format check (username ~ '^[a-z0-9._]{3,24}$'),
  display_name text not null
    constraint display_name_length check (char_length(trim(display_name)) between 1 and 50),
  bio text not null default ''
    constraint bio_length check (char_length(bio) <= 240),
  avatar_url text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  role text not null default 'resident'
    check (role in ('resident', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Private apartment numbers: separated from public profiles so other residents
-- can never read a neighbor's unit number even via direct API queries.
create table if not exists public.resident_private (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  apartment_number text not null
    constraint apt_length check (char_length(trim(apartment_number)) between 1 and 30),
  updated_at timestamptz not null default now()
);

create table if not exists public.swipes (
  id uuid primary key default gen_random_uuid(),
  swiper_id uuid not null references public.profiles(id) on delete cascade,
  target_id uuid not null references public.profiles(id) on delete cascade,
  action text not null check (action in ('like', 'pass')),
  created_at timestamptz not null default now(),
  unique (swiper_id, target_id),
  check (swiper_id <> target_id)
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  origin text not null default 'dm' check (origin in ('match', 'dm')),
  last_message_preview text,
  last_message_sender_id uuid references public.profiles(id) on delete set null,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_a, user_b),
  check (user_a < user_b)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null
    constraint message_body_check check (char_length(trim(body)) between 1 and 2000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- Indexes for fast queries
create index if not exists idx_profiles_status on public.profiles(status);
create index if not exists idx_profiles_username on public.profiles(username);
create index if not exists idx_swipes_swiper on public.swipes(swiper_id, action);
create index if not exists idx_swipes_target on public.swipes(target_id, action);
create index if not exists idx_conversations_users on public.conversations(user_a, user_b);
create index if not exists idx_conversations_last_msg on public.conversations(last_message_at desc);
create index if not exists idx_messages_convo_created on public.messages(conversation_id, created_at asc);
create index if not exists idx_blocks_blocked on public.blocks(blocked_id);

-- ----------------------------------------------------------------------------
-- 2. Security Helper Functions
-- ----------------------------------------------------------------------------

create or replace function public.is_approved()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'approved'
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'approved'
  );
$$;

create or replace function public.is_blocked_between(u1 uuid, u2 uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = u1 and blocked_id = u2)
       or (blocker_id = u2 and blocked_id = u1)
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. Triggers
-- ----------------------------------------------------------------------------

-- Automatically create profile + private unit record on signup.
-- The VERY FIRST user to register is automatically made an approved admin!
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_username text;
  v_display_name text;
  v_apt text;
  v_bio text;
  v_is_first boolean;
begin
  v_username := lower(trim(coalesce(
    new.raw_user_meta_data->>'username',
    split_part(coalesce(new.email, ''), '@', 1)
  )));
  v_display_name := trim(coalesce(new.raw_user_meta_data->>'display_name', v_username));
  v_apt := trim(coalesce(new.raw_user_meta_data->>'apartment_number', 'N/A'));
  v_bio := left(trim(coalesce(new.raw_user_meta_data->>'bio', '')), 240);

  -- Lock table briefly so first-admin check is race-free
  lock table public.profiles in share row exclusive mode;
  select not exists (select 1 from public.profiles) into v_is_first;

  insert into public.profiles (id, username, display_name, bio, status, role)
  values (
    new.id,
    v_username,
    v_display_name,
    v_bio,
    case when v_is_first then 'approved' else 'pending' end,
    case when v_is_first then 'admin' else 'resident' end
  );

  insert into public.resident_private (user_id, apartment_number)
  values (new.id, v_apt);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Prevent non-admin users from escalating their own role, status, or username
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  if not public.is_admin() then
    if new.role is distinct from old.role
       or new.status is distinct from old.status
       or new.username is distinct from old.username then
      raise exception 'Not permitted to modify role, status, or username';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_fields on public.profiles;
create trigger trg_protect_profile_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- Keep conversation preview & timestamp updated on every new message
create or replace function public.sync_conversation_last_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations
  set
    last_message_preview = left(new.body, 140),
    last_message_sender_id = new.sender_id,
    last_message_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists trg_sync_conversation_last_message on public.messages;
create trigger trg_sync_conversation_last_message
  after insert on public.messages
  for each row execute function public.sync_conversation_last_message();

-- ----------------------------------------------------------------------------
-- 4. RPC Functions
-- ----------------------------------------------------------------------------

-- Check username availability during signup without exposing profiles
create or replace function public.check_username_available(p_username text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.profiles
    where username = lower(trim(p_username))
  );
$$;

grant execute on function public.check_username_available(text) to anon, authenticated;

-- Record a swipe (like/pass) and auto-create a match conversation on mutual like
create or replace function public.record_swipe(p_target_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_mutual boolean := false;
  v_convo_id uuid := null;
  v_a uuid;
  v_b uuid;
begin
  if v_me is null or not public.is_approved() then
    raise exception 'Account must be approved';
  end if;

  if p_action not in ('like', 'pass') then
    raise exception 'Invalid swipe action';
  end if;

  if v_me = p_target_id then
    raise exception 'Cannot swipe on yourself';
  end if;

  if not exists (
    select 1 from public.profiles where id = p_target_id and status = 'approved'
  ) then
    raise exception 'Target resident is not available';
  end if;

  if public.is_blocked_between(v_me, p_target_id) then
    raise exception 'Action not allowed';
  end if;

  insert into public.swipes (swiper_id, target_id, action)
  values (v_me, p_target_id, p_action)
  on conflict (swiper_id, target_id)
  do update set action = excluded.action, created_at = now();

  if p_action = 'like' then
    select exists (
      select 1 from public.swipes
      where swiper_id = p_target_id
        and target_id = v_me
        and action = 'like'
    ) into v_mutual;

    if v_mutual then
      v_a := least(v_me, p_target_id);
      v_b := greatest(v_me, p_target_id);

      insert into public.conversations (user_a, user_b, origin)
      values (v_a, v_b, 'match')
      on conflict (user_a, user_b)
      do update set origin = 'match'
      returning id into v_convo_id;
    end if;
  end if;

  return jsonb_build_object(
    'matched', v_mutual,
    'conversation_id', v_convo_id
  );
end;
$$;

grant execute on function public.record_swipe(uuid, text) to authenticated;

-- Reset all 'pass' swipes for the current user so they can re-browse skipped profiles
create or replace function public.reset_skipped_profiles()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if auth.uid() is null or not public.is_approved() then
    raise exception 'Account must be approved';
  end if;

  delete from public.swipes
  where swiper_id = auth.uid() and action = 'pass';

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

grant execute on function public.reset_skipped_profiles() to authenticated;

-- Get or create a 1-on-1 DM conversation (used from @username search)
create or replace function public.get_or_create_dm(p_target_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_a uuid;
  v_b uuid;
  v_convo_id uuid;
begin
  if v_me is null or not public.is_approved() then
    raise exception 'Account must be approved';
  end if;

  if v_me = p_target_id then
    raise exception 'Cannot message yourself';
  end if;

  if not exists (
    select 1 from public.profiles where id = p_target_id and status = 'approved'
  ) then
    raise exception 'Target resident is not available';
  end if;

  if public.is_blocked_between(v_me, p_target_id) then
    raise exception 'Cannot start conversation with this user';
  end if;

  v_a := least(v_me, p_target_id);
  v_b := greatest(v_me, p_target_id);

  insert into public.conversations (user_a, user_b, origin)
  values (v_a, v_b, 'dm')
  on conflict (user_a, user_b)
  do update set user_a = excluded.user_a
  returning id into v_convo_id;

  return v_convo_id;
end;
$$;

grant execute on function public.get_or_create_dm(uuid) to authenticated;

-- Mark incoming messages in a conversation as read
create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_approved() then
    return;
  end if;

  update public.messages
  set read_at = now()
  where conversation_id = p_conversation_id
    and sender_id <> auth.uid()
    and read_at is null
    and exists (
      select 1 from public.conversations c
      where c.id = p_conversation_id
        and (c.user_a = auth.uid() or c.user_b = auth.uid())
    );
end;
$$;

grant execute on function public.mark_conversation_read(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Table Grants & Row-Level Security (RLS)
-- ----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated, service_role;
grant select, update on public.profiles to authenticated;
grant select, update on public.resident_private to authenticated;
grant select, delete on public.swipes to authenticated;
grant select on public.conversations to authenticated;
grant select, insert on public.messages to authenticated;
grant select, insert, delete on public.blocks to authenticated;
grant all on public.profiles, public.resident_private, public.swipes, public.conversations, public.messages, public.blocks to service_role;

alter table public.profiles enable row level security;
alter table public.resident_private enable row level security;
alter table public.swipes enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.blocks enable row level security;

-- PROFILES
drop policy if exists "profiles_select_self" on public.profiles;
create policy "profiles_select_self"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "profiles_select_approved_neighbors" on public.profiles;
create policy "profiles_select_approved_neighbors"
  on public.profiles for select
  using (
    public.is_approved()
    and status = 'approved'
    and not public.is_blocked_between(auth.uid(), id)
  );

drop policy if exists "profiles_select_admin" on public.profiles;
create policy "profiles_select_admin"
  on public.profiles for select
  using (public.is_admin());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin"
  on public.profiles for update
  using (public.is_admin());

-- RESIDENT_PRIVATE (Apartment numbers: strictly self or admin!)
drop policy if exists "resident_private_select_self_or_admin" on public.resident_private;
create policy "resident_private_select_self_or_admin"
  on public.resident_private for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "resident_private_update_self" on public.resident_private;
create policy "resident_private_update_self"
  on public.resident_private for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- SWIPES
drop policy if exists "swipes_select_own" on public.swipes;
create policy "swipes_select_own"
  on public.swipes for select
  using (auth.uid() = swiper_id and public.is_approved());

drop policy if exists "swipes_delete_own_pass" on public.swipes;
create policy "swipes_delete_own_pass"
  on public.swipes for delete
  using (auth.uid() = swiper_id and action = 'pass' and public.is_approved());

-- CONVERSATIONS
drop policy if exists "conversations_select_participant" on public.conversations;
create policy "conversations_select_participant"
  on public.conversations for select
  using (
    public.is_approved()
    and (auth.uid() = user_a or auth.uid() = user_b)
    and not public.is_blocked_between(user_a, user_b)
  );

-- MESSAGES
drop policy if exists "messages_select_participant" on public.messages;
create policy "messages_select_participant"
  on public.messages for select
  using (
    public.is_approved()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.user_a = auth.uid() or c.user_b = auth.uid())
        and not public.is_blocked_between(c.user_a, c.user_b)
    )
  );

drop policy if exists "messages_insert_participant" on public.messages;
create policy "messages_insert_participant"
  on public.messages for insert
  with check (
    public.is_approved()
    and sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.user_a = auth.uid() or c.user_b = auth.uid())
        and not public.is_blocked_between(c.user_a, c.user_b)
    )
  );

-- BLOCKS
drop policy if exists "blocks_select_own" on public.blocks;
create policy "blocks_select_own"
  on public.blocks for select
  using (auth.uid() = blocker_id);

drop policy if exists "blocks_insert_own" on public.blocks;
create policy "blocks_insert_own"
  on public.blocks for insert
  with check (auth.uid() = blocker_id and public.is_approved());

drop policy if exists "blocks_delete_own" on public.blocks;
create policy "blocks_delete_own"
  on public.blocks for delete
  using (auth.uid() = blocker_id);

-- ----------------------------------------------------------------------------
-- 6. Storage Bucket for Optional Profile Photos
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "avatars_user_insert" on storage.objects;
create policy "avatars_user_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_user_update" on storage.objects;
create policy "avatars_user_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_user_delete" on storage.objects;
create policy "avatars_user_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ----------------------------------------------------------------------------
-- 7. Realtime Publication
-- ----------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversations'
  ) then
    alter publication supabase_realtime add table public.conversations;
  end if;
end $$;
