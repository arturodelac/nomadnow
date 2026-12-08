-- ============================================================================
-- NomadNow — Discussions (Posts, Likes/Dislikes, Comments) + Auto-Approval
-- Run this once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Switch new signups to automatic approval (first user still becomes admin)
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

  lock table public.profiles in share row exclusive mode;
  select not exists (select 1 from public.profiles) into v_is_first;

  insert into public.profiles (id, username, display_name, bio, status, role)
  values (
    new.id,
    v_username,
    v_display_name,
    v_bio,
    'approved',
    case when v_is_first then 'admin' else 'resident' end
  );

  insert into public.resident_private (user_id, apartment_number)
  values (new.id, v_apt);

  return new;
end;
$$;

-- Approve any currently pending accounts
update public.profiles set status = 'approved' where status = 'pending';

-- 2. Discussion tables
create table if not exists public.discussion_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null
    constraint discussion_title_length check (char_length(trim(title)) between 1 and 120),
  body text not null default ''
    constraint discussion_body_length check (char_length(body) <= 2000),
  image_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.discussion_votes (
  post_id uuid not null references public.discussion_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  vote smallint not null check (vote in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.discussion_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.discussion_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null
    constraint discussion_comment_length check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_discussion_posts_created
  on public.discussion_posts(created_at desc);
create index if not exists idx_discussion_comments_post_created
  on public.discussion_comments(post_id, created_at asc);
create index if not exists idx_discussion_votes_post
  on public.discussion_votes(post_id);

-- 3. Grants
grant select, insert, update, delete on public.discussion_posts to authenticated;
grant select, insert, update, delete on public.discussion_votes to authenticated;
grant select, insert, update, delete on public.discussion_comments to authenticated;
grant all on public.discussion_posts, public.discussion_votes, public.discussion_comments to service_role;

-- 4. Row-Level Security
alter table public.discussion_posts enable row level security;
alter table public.discussion_votes enable row level security;
alter table public.discussion_comments enable row level security;

-- POSTS
drop policy if exists "discussion_posts_select_approved" on public.discussion_posts;
create policy "discussion_posts_select_approved"
  on public.discussion_posts for select
  using (public.is_approved());

drop policy if exists "discussion_posts_insert_approved" on public.discussion_posts;
create policy "discussion_posts_insert_approved"
  on public.discussion_posts for insert
  with check (public.is_approved() and author_id = auth.uid());

drop policy if exists "discussion_posts_update_author_or_admin" on public.discussion_posts;
create policy "discussion_posts_update_author_or_admin"
  on public.discussion_posts for update
  using (public.is_approved() and (author_id = auth.uid() or public.is_admin()));

drop policy if exists "discussion_posts_delete_author_or_admin" on public.discussion_posts;
create policy "discussion_posts_delete_author_or_admin"
  on public.discussion_posts for delete
  using (public.is_approved() and (author_id = auth.uid() or public.is_admin()));

-- VOTES
drop policy if exists "discussion_votes_select_approved" on public.discussion_votes;
create policy "discussion_votes_select_approved"
  on public.discussion_votes for select
  using (public.is_approved());

drop policy if exists "discussion_votes_insert_self" on public.discussion_votes;
create policy "discussion_votes_insert_self"
  on public.discussion_votes for insert
  with check (public.is_approved() and user_id = auth.uid());

drop policy if exists "discussion_votes_update_self" on public.discussion_votes;
create policy "discussion_votes_update_self"
  on public.discussion_votes for update
  using (public.is_approved() and user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "discussion_votes_delete_self" on public.discussion_votes;
create policy "discussion_votes_delete_self"
  on public.discussion_votes for delete
  using (public.is_approved() and user_id = auth.uid());

-- COMMENTS
drop policy if exists "discussion_comments_select_approved" on public.discussion_comments;
create policy "discussion_comments_select_approved"
  on public.discussion_comments for select
  using (public.is_approved());

drop policy if exists "discussion_comments_insert_approved" on public.discussion_comments;
create policy "discussion_comments_insert_approved"
  on public.discussion_comments for insert
  with check (public.is_approved() and author_id = auth.uid());

drop policy if exists "discussion_comments_delete_author_or_admin" on public.discussion_comments;
create policy "discussion_comments_delete_author_or_admin"
  on public.discussion_comments for delete
  using (public.is_approved() and (author_id = auth.uid() or public.is_admin()));

-- 5. Storage bucket for optional discussion images
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'discussion-images',
  'discussion-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "discussion_images_public_read" on storage.objects;
create policy "discussion_images_public_read"
  on storage.objects for select
  using (bucket_id = 'discussion-images');

drop policy if exists "discussion_images_user_insert" on storage.objects;
create policy "discussion_images_user_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'discussion-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "discussion_images_user_delete" on storage.objects;
create policy "discussion_images_user_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'discussion-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 6. Realtime publication
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'discussion_posts'
  ) then
    alter publication supabase_realtime add table public.discussion_posts;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'discussion_votes'
  ) then
    alter publication supabase_realtime add table public.discussion_votes;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'discussion_comments'
  ) then
    alter publication supabase_realtime add table public.discussion_comments;
  end if;
end $$;
