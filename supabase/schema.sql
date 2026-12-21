-- Z v0.2 database foundation
-- Run once in Supabase SQL Editor. Do not disable Row Level Security.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (char_length(username) between 3 and 30),
  display_name text check (display_name is null or char_length(display_name) <= 60),
  bio text not null default '' check (char_length(bio) <= 160),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create table if not exists public.likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists posts_created_at_idx on public.posts (created_at desc);
create index if not exists posts_author_id_created_at_idx on public.posts (author_id, created_at desc);
create index if not exists follows_following_id_idx on public.follows (following_id);
create index if not exists likes_post_id_idx on public.likes (post_id);
create index if not exists comments_post_id_created_at_idx on public.comments (post_id, created_at);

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

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists posts_set_updated_at on public.posts;
create trigger posts_set_updated_at before update on public.posts
for each row execute function public.set_updated_at();

drop trigger if exists comments_set_updated_at on public.comments;
create trigger comments_set_updated_at before update on public.comments
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  chosen_name text;
begin
  chosen_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'username', ''),
    'z_' || substr(replace(new.id::text, '-', ''), 1, 12)
  );

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    chosen_name,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(coalesce(new.email, 'Z member'), '@', 1))
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.follows enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;

drop policy if exists "Profiles are publicly readable" on public.profiles;
create policy "Profiles are publicly readable" on public.profiles
for select to anon, authenticated using (true);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile" on public.profiles
for update to authenticated using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

drop policy if exists "Posts are publicly readable" on public.posts;
create policy "Posts are publicly readable" on public.posts
for select to anon, authenticated using (true);

drop policy if exists "Users can create their own posts" on public.posts;
create policy "Users can create their own posts" on public.posts
for insert to authenticated with check ((select auth.uid()) = author_id);

drop policy if exists "Users can update their own posts" on public.posts;
create policy "Users can update their own posts" on public.posts
for update to authenticated using ((select auth.uid()) = author_id)
with check ((select auth.uid()) = author_id);

drop policy if exists "Users can delete their own posts" on public.posts;
create policy "Users can delete their own posts" on public.posts
for delete to authenticated using ((select auth.uid()) = author_id);

drop policy if exists "Follows are publicly readable" on public.follows;
create policy "Follows are publicly readable" on public.follows
for select to anon, authenticated using (true);

drop policy if exists "Users can follow as themselves" on public.follows;
create policy "Users can follow as themselves" on public.follows
for insert to authenticated with check ((select auth.uid()) = follower_id);

drop policy if exists "Users can unfollow as themselves" on public.follows;
create policy "Users can unfollow as themselves" on public.follows
for delete to authenticated using ((select auth.uid()) = follower_id);

drop policy if exists "Likes are publicly readable" on public.likes;
create policy "Likes are publicly readable" on public.likes
for select to anon, authenticated using (true);

drop policy if exists "Users can like as themselves" on public.likes;
create policy "Users can like as themselves" on public.likes
for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Users can remove their own likes" on public.likes;
create policy "Users can remove their own likes" on public.likes
for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Comments are publicly readable" on public.comments;
create policy "Comments are publicly readable" on public.comments
for select to anon, authenticated using (true);

drop policy if exists "Users can create their own comments" on public.comments;
create policy "Users can create their own comments" on public.comments
for insert to authenticated with check ((select auth.uid()) = author_id);

drop policy if exists "Users can update their own comments" on public.comments;
create policy "Users can update their own comments" on public.comments
for update to authenticated using ((select auth.uid()) = author_id)
with check ((select auth.uid()) = author_id);

drop policy if exists "Users can delete their own comments" on public.comments;
create policy "Users can delete their own comments" on public.comments
for delete to authenticated using ((select auth.uid()) = author_id);

grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.posts, public.follows, public.likes, public.comments to anon, authenticated;
grant insert, update, delete on public.profiles, public.posts, public.follows, public.likes, public.comments to authenticated;

-- Enable realtime publication for live feed updates (safe if already present).
do $$
begin
  alter publication supabase_realtime add table public.posts;
exception
  when duplicate_object then null;
  when undefined_object then raise notice 'supabase_realtime publication was not found; enable it in Database > Publications.';
end;
$$;
