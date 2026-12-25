-- ============================================================
-- Travel Loop · 可选云端备份（Supabase / PostgreSQL）
-- 在 Supabase 控制台 → SQL Editor 中执行本文件即可。
-- 说明：
--   1. 表结构极简：每个行程一行，data 存完整 trip.json。
--   2. 开启 RLS，每人只能读写自己的行程（owner_id = auth.uid()）。
--   3. 登录使用邮箱 + 密码：请在 Authentication → Providers 中启用 Email，
--      并关闭 "Confirm email"（否则注册后拿不到登录态）。
--   4. 若你的项目启用了 RLS 但未暴露 public schema，请确认 API 设置包含 public。
--   5. 主键为 (owner_id, id)：不同用户可以使用相同的行程 id（例如都导入示例行程），
--      客户端上传时使用 on_conflict=owner_id,id。
--      若已按旧版（id 单列主键）建表，请先执行迁移：
--        alter table public.trips drop constraint trips_pkey;
--        alter table public.trips add primary key (owner_id, id);
-- ============================================================

create table if not exists public.trips (
  id text not null,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, id)
);

create index if not exists trips_owner_idx on public.trips (owner_id, updated_at desc);

alter table public.trips enable row level security;

revoke all on table public.trips from anon;
grant select, insert, update, delete on table public.trips to authenticated;

drop policy if exists "trips_select_own" on public.trips;
create policy "trips_select_own" on public.trips
  for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "trips_insert_own" on public.trips;
create policy "trips_insert_own" on public.trips
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);

drop policy if exists "trips_update_own" on public.trips;
create policy "trips_update_own" on public.trips
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "trips_delete_own" on public.trips;
create policy "trips_delete_own" on public.trips
  for delete to authenticated
  using ((select auth.uid()) = owner_id);
