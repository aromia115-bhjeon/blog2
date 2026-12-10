-- Supabase SQL Editor에서 실행하여 조회수 및 좋아요 테이블과 RPC 함수를 생성하세요.

create table if not exists public.post_stats (
  slug text primary key,
  views bigint not null default 0,
  likes bigint not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.post_stats enable row level security;

-- 누구나 글 통계를 읽을 수 있도록 허용
create policy "Allow public read on post_stats"
  on public.post_stats
  for select
  to anon, authenticated
  using (true);

-- 조회수 1 증가 함수 (Atomic upsert)
create or replace function public.increment_view(post_slug text)
returns bigint
language plpgsql
security definer
as $$
declare
  new_views bigint;
begin
  insert into public.post_stats (slug, views, likes)
  values (post_slug, 1, 0)
  on conflict (slug)
  do update set
    views = public.post_stats.views + 1,
    updated_at = now()
  returning views into new_views;

  return new_views;
end;
$$;

-- 좋아요 1 증가/감소 함수 (delta: 1 또는 -1)
create or replace function public.toggle_like(post_slug text, delta integer)
returns bigint
language plpgsql
security definer
as $$
declare
  new_likes bigint;
begin
  insert into public.post_stats (slug, views, likes)
  values (post_slug, 0, greatest(delta, 0))
  on conflict (slug)
  do update set
    likes = greatest(public.post_stats.likes + delta, 0),
    updated_at = now()
  returning likes into new_likes;

  return new_likes;
end;
$$;

grant execute on function public.increment_view(text) to anon, authenticated;
grant execute on function public.toggle_like(text, integer) to anon, authenticated;
