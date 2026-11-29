-- =====================================================================
-- 美食地圖 資料庫結構
-- 用法：Supabase 後台 → SQL Editor → New query → 整份貼上
--       先把最下面的 'YOUR_EMAIL@example.com' 改成你的 Email → Run
-- =====================================================================

-- 家庭成員名單（只有名單裡的 Email 能看到資料）
create table if not exists public.members (
  email text primary key,
  display_name text not null default '',
  is_owner boolean not null default false,
  user_id uuid unique references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text default '',
  lat double precision,
  lng double precision,
  google_url text default '',
  category text default '',
  tags text[] not null default '{}',
  note text default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dishes (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places(id) on delete cascade,
  name text not null,
  price numeric,
  note text default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists dishes_place_idx on public.dishes(place_id);

create table if not exists public.visits (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places(id) on delete cascade,
  visited_on date not null default current_date,
  note text default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists visits_place_idx on public.visits(place_id);

create table if not exists public.visit_items (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits(id) on delete cascade,
  dish_id uuid not null references public.dishes(id) on delete cascade,
  qty integer not null default 1 check (qty > 0)
);
create index if not exists visit_items_visit_idx on public.visit_items(visit_id);

create table if not exists public.place_ratings (
  place_id uuid not null references public.places(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  stars smallint not null check (stars between 1 and 5),
  updated_at timestamptz not null default now(),
  primary key (place_id, user_id)
);

create table if not exists public.dish_ratings (
  dish_id uuid not null references public.dishes(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  stars smallint not null check (stars between 1 and 5),
  updated_at timestamptz not null default now(),
  primary key (dish_id, user_id)
);

-- ---------- 權限判斷 ----------
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where lower(email) = lower(auth.jwt() ->> 'email'));
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where lower(email) = lower(auth.jwt() ->> 'email') and is_owner);
$$;

-- 登入後把帳號綁到名單（回傳是否在名單裡）
create or replace function public.claim_member() returns boolean
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.members set user_id = null
    where user_id = auth.uid() and lower(email) <> lower(auth.jwt() ->> 'email');
  update public.members set user_id = auth.uid()
    where lower(email) = lower(auth.jwt() ->> 'email');
  get diagnostics n = row_count;
  return n > 0;
end $$;

create or replace function public.rename_me(new_name text) returns void
language sql security definer set search_path = public as $$
  update public.members set display_name = left(trim(new_name), 30) where user_id = auth.uid();
$$;

-- 給 GitHub 排程每週「戳一下」，避免免費專案閒置被暫停
create or replace function public.ping() returns integer
language sql stable as $$ select 1; $$;

-- ---------- Row Level Security ----------
alter table public.members enable row level security;
alter table public.places enable row level security;
alter table public.dishes enable row level security;
alter table public.visits enable row level security;
alter table public.visit_items enable row level security;
alter table public.place_ratings enable row level security;
alter table public.dish_ratings enable row level security;

drop policy if exists "members read" on public.members;
drop policy if exists "members owner write" on public.members;
create policy "members read" on public.members for select to authenticated using (public.is_member());
create policy "members owner write" on public.members for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

do $$
declare t text;
begin
  foreach t in array array['places', 'dishes', 'visits', 'visit_items'] loop
    execute format('drop policy if exists "family all" on public.%I', t);
    execute format('create policy "family all" on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
  end loop;
  foreach t in array array['place_ratings', 'dish_ratings'] loop
    execute format('drop policy if exists "family read" on public.%I', t);
    execute format('drop policy if exists "own write" on public.%I', t);
    execute format('create policy "family read" on public.%I for select to authenticated using (public.is_member())', t);
    execute format('create policy "own write" on public.%I for all to authenticated using (public.is_member() and user_id = auth.uid()) with check (public.is_member() and user_id = auth.uid())', t);
  end loop;
end $$;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.is_member(), public.is_owner(), public.claim_member(), public.rename_me(text) to authenticated;
grant execute on function public.ping() to anon, authenticated;

-- ---------- 把自己設成管理者（主評分）----------
-- ↓↓↓ 把 YOUR_EMAIL@example.com 改成你登入要用的 Email，名字也可以改 ↓↓↓
insert into public.members (email, display_name, is_owner)
values (lower('YOUR_EMAIL@example.com'), '我', true)
on conflict (email) do update set is_owner = true;
