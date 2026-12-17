-- MYMAM Wiki: 테이블, 권한(RLS), 버전 기록, 초대
-- 원칙: anon 은 아무 권한도 없다. authenticated 는 members 에 있을 때만 읽고, 역할에 따라 쓴다.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create type public.wiki_role as enum ('owner', 'editor', 'viewer');

-- ───────────── 멤버
create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null check (char_length(display_name) between 1 and 40),
  role public.wiki_role not null,
  created_at timestamptz not null default now()
);

create function private.my_role() returns public.wiki_role
language sql stable security definer set search_path = '' as $$
  select role from public.members where user_id = (select auth.uid())
$$;
revoke all on function private.my_role() from public, anon;
grant execute on function private.my_role() to authenticated;

-- ───────────── 초대 · 비밀번호 재설정 링크 (토큰은 해시만 저장)
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'invite' check (kind in ('invite', 'reset')),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  role public.wiki_role,
  target_user uuid references public.members (user_id) on delete cascade,
  label text check (char_length(label) <= 80),
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  claim_id uuid,
  claimed_at timestamptz,
  used_at timestamptz,
  used_by uuid,
  revoked_at timestamptz,
  check ((kind = 'invite' and role is not null and target_user is null)
      or (kind = 'reset' and role is null and target_user is not null))
);
create index invites_target_user_idx on public.invites (target_user);

-- ───────────── 페이지
create table public.pages (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.pages (id) on delete restrict,
  position double precision not null default 0,
  title text not null default '' check (char_length(title) <= 200),
  icon text not null default 'file' check (icon ~ '^[a-z0-9-]{1,40}$'),
  props jsonb not null default '[]' check (jsonb_typeof(props) = 'array' and octet_length(props::text) <= 50000),
  content jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'
    check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 2000000),
  version integer not null default 1,
  restored_from integer,
  search_text text not null default '',
  trashed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text
);
create index pages_parent_idx on public.pages (parent_id, position);

create table public.page_versions (
  id bigint generated always as identity primary key,
  page_id uuid not null references public.pages (id) on delete restrict,
  version integer not null,
  title text not null,
  icon text not null,
  props jsonb not null,
  content jsonb not null,
  restored_from integer,
  saved_by uuid,
  saved_by_name text,
  created_at timestamptz not null default now(),
  saved_at timestamptz not null default now(),
  unique (page_id, version)
);

-- ───────────── 트리거
-- 마지막 소유자는 강등·삭제할 수 없다. 소유자 자격을 잃으면 그 사람이 만든 미사용 링크도 취소된다.
create function private.guard_members() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    perform pg_advisory_xact_lock(hashtext('mymam-wiki:owners'));
    if not exists (select 1 from public.members where role = 'owner' and user_id <> old.user_id) then
      raise exception 'LAST_OWNER' using errcode = 'P0001', hint = '마지막 소유자는 내보내거나 역할을 바꿀 수 없습니다.';
    end if;
    update public.invites set revoked_at = now()
      where created_by = old.user_id and used_at is null and revoked_at is null;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger guard_members before update or delete on public.members
  for each row execute function private.guard_members();

-- 내보낸 사람의 로그인 계정도 지운다(같은 이메일로 다시 초대할 수 있게).
create function private.drop_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users where id = old.user_id;
  return null;
end $$;
create trigger drop_account after delete on public.members
  for each row execute function private.drop_account();

-- 만든 사람과 만료 시각은 서버가 정한다. 취소는 되돌릴 수 없다.
create function private.guard_invites() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null then
      new.created_by := (select auth.uid());
      new.expires_at := now() + case when new.kind = 'reset' then interval '1 day' else interval '7 days' end;
    end if;
  elsif old.revoked_at is not null then
    new.revoked_at := old.revoked_at;
  elsif new.revoked_at is not null then
    new.revoked_at := now();
  end if;
  return new;
end $$;
create trigger guard_invites before insert or update on public.invites
  for each row execute function private.guard_invites();

create function private.before_page_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  changed boolean := tg_op = 'INSERT';
begin
  if tg_op = 'UPDATE' then
    changed := (new.title, new.icon, new.props, new.content) is distinct from (old.title, old.icon, old.props, old.content)
               or new.restored_from is not null;
  end if;
  if new.parent_id is not null and (tg_op = 'INSERT' or new.parent_id is distinct from old.parent_id) then
    perform pg_advisory_xact_lock(hashtext('mymam-wiki:tree'));
    if exists (
      with recursive up as (
        select p.id, p.parent_id from public.pages p where p.id = new.parent_id
        union
        select p.id, p.parent_id from public.pages p join up on p.id = up.parent_id
      ) select 1 from up where up.id = new.id
    ) then
      raise exception 'PAGE_CYCLE' using errcode = 'P0001', hint = '자기 자신이나 하위 페이지 아래로 옮길 수 없습니다.';
    end if;
  end if;
  if changed then
    new.version := case when tg_op = 'INSERT' then 1 else old.version + 1 end;
    new.updated_at := now();
    new.updated_by := (select auth.uid());
    new.updated_by_name := (select display_name from public.members where user_id = (select auth.uid()));
    new.search_text := coalesce((select string_agg(t #>> '{}', ' ') from jsonb_path_query(new.content, 'strict $.**.text') t), '')
      || ' ' || coalesce((select string_agg(v #>> '{}', ' ') from jsonb_path_query(new.props, 'strict $.**') v where jsonb_typeof(v) = 'string'), '');
  end if;
  return new;
end $$;
create trigger before_page_write before insert or update on public.pages
  for each row execute function private.before_page_write();

-- 버전 기록. 같은 사람이 5분 안에 이어서 저장하면 한 기록으로 묶는다.
-- 되돌리기와 내용이 절반 넘게 줄어든 저장은 항상 새 기록으로 남긴다.
create function private.after_page_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  last public.page_versions;
begin
  if tg_op = 'UPDATE' and new.version = old.version then return null; end if;
  select * into last from public.page_versions where page_id = new.id order by version desc limit 1;
  if last.id is not null and tg_op = 'UPDATE'
     and new.restored_from is null and last.restored_from is null
     and last.version > 1
     and last.saved_by is not distinct from new.updated_by
     and last.created_at > now() - interval '5 minutes'
     and octet_length(new.content::text) * 2 >= octet_length(last.content::text) then
    update public.page_versions
      set version = new.version, title = new.title, icon = new.icon, props = new.props,
          content = new.content, saved_at = now(), saved_by_name = new.updated_by_name
      where id = last.id;
  else
    insert into public.page_versions (page_id, version, title, icon, props, content, restored_from, saved_by, saved_by_name)
    values (new.id, new.version, new.title, new.icon, new.props, new.content, new.restored_from, new.updated_by, new.updated_by_name);
  end if;
  return null;
end $$;
create trigger after_page_write after insert or update on public.pages
  for each row execute function private.after_page_write();

revoke all on all functions in schema private from public, anon;
grant execute on function private.my_role() to authenticated;

-- ───────────── 권한: 모두 걷어낸 뒤 필요한 열만 준다
alter table public.members enable row level security;
alter table public.invites enable row level security;
alter table public.pages enable row level security;
alter table public.page_versions enable row level security;
revoke all on public.members, public.invites, public.pages, public.page_versions from public, anon, authenticated;

grant select, update (role), delete on public.members to authenticated;
grant select (id, kind, role, target_user, label, created_by, created_at, expires_at, used_at, used_by, revoked_at),
      insert (token_hash, kind, role, target_user, label),
      update (revoked_at) on public.invites to authenticated;
grant select,
      insert (id, parent_id, position, title, icon, props, content),
      update (parent_id, position, title, icon, props, content, trashed_at, restored_from) on public.pages to authenticated;
grant select on public.page_versions to authenticated;
grant all on public.members, public.invites, public.pages, public.page_versions to service_role;

create policy "본인 또는 소유자가 멤버를 본다" on public.members for select to authenticated
  using (user_id = (select auth.uid()) or (select private.my_role()) = 'owner');
create policy "소유자만 역할을 바꾼다" on public.members for update to authenticated
  using ((select private.my_role()) = 'owner') with check ((select private.my_role()) = 'owner');
create policy "소유자만 내보낸다" on public.members for delete to authenticated
  using ((select private.my_role()) = 'owner');

create policy "소유자만 초대를 본다" on public.invites for select to authenticated
  using ((select private.my_role()) = 'owner');
create policy "소유자만 초대를 만든다" on public.invites for insert to authenticated
  with check ((select private.my_role()) = 'owner' and created_by = (select auth.uid()));
create policy "소유자만 초대를 취소한다" on public.invites for update to authenticated
  using ((select private.my_role()) = 'owner') with check ((select private.my_role()) = 'owner');

create policy "멤버만 페이지를 본다" on public.pages for select to authenticated
  using ((select private.my_role()) is not null);
create policy "편집자가 페이지를 만든다" on public.pages for insert to authenticated
  with check ((select private.my_role()) in ('owner', 'editor'));
create policy "편집자가 페이지를 고친다" on public.pages for update to authenticated
  using ((select private.my_role()) in ('owner', 'editor')) with check ((select private.my_role()) in ('owner', 'editor'));

create policy "멤버만 버전 기록을 본다" on public.page_versions for select to authenticated
  using ((select private.my_role()) is not null);

-- ───────────── 검색 (호출한 사람의 권한으로 실행)
create function public.search_pages(q text) returns table (id uuid, title text, icon text, snippet text)
language sql stable security invoker set search_path = '' as $$
  with k as (select lower(btrim(left(q, 100))) as s)
  select p.id, p.title, p.icon,
    case when position(k.s in lower(p.search_text)) > 0
      then substr(p.search_text, greatest(1, position(k.s in lower(p.search_text)) - 30), 110) else '' end
  from public.pages p, k
  where k.s <> '' and p.trashed_at is null
    and (position(k.s in lower(p.title)) > 0 or position(k.s in lower(p.search_text)) > 0)
  order by position(k.s in lower(p.title)) = 0, p.updated_at desc
  limit 30
$$;
revoke all on function public.search_pages(text) from public, anon;
grant execute on function public.search_pages(text) to authenticated;

-- ───────────── 초대 처리 (Edge Function 의 service_role 만 호출)
create function public.peek_invite(p_hash text)
returns table (kind text, role public.wiki_role, email text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.kind, i.role, m.email, i.expires_at
  from public.invites i left join public.members m on m.user_id = i.target_user
  where i.token_hash = p_hash and i.used_at is null and i.revoked_at is null and i.expires_at > now()
$$;

-- 한 번에 한 요청만 링크를 붙잡는다. 처리 중 멈추면 2분 뒤 다시 쓸 수 있다.
create function public.claim_invite(p_hash text)
returns table (invite_id uuid, claim_id uuid, kind text, target_user uuid)
language sql volatile security definer set search_path = '' as $$
  update public.invites i set claim_id = gen_random_uuid(), claimed_at = now()
  where i.token_hash = p_hash and i.used_at is null and i.revoked_at is null and i.expires_at > now()
    and (i.claimed_at is null or i.claimed_at < now() - interval '2 minutes')
  returning i.id, i.claim_id, i.kind, i.target_user
$$;

create function public.release_invite(p_invite uuid, p_claim uuid) returns void
language sql volatile security definer set search_path = '' as $$
  update public.invites set claim_id = null, claimed_at = null
  where id = p_invite and claim_id = p_claim and used_at is null
$$;

create function public.finish_invite(p_invite uuid, p_claim uuid, p_user uuid, p_name text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare r public.wiki_role;
begin
  update public.invites set used_at = now(), used_by = p_user
    where id = p_invite and claim_id = p_claim and kind = 'invite' and used_at is null and revoked_at is null
    returning role into r;
  if r is null then raise exception 'INVITE_INVALID'; end if;
  insert into public.members (user_id, email, display_name, role)
    select u.id, u.email, p_name, r from auth.users u where u.id = p_user;
  if not found then raise exception 'USER_MISSING'; end if;
end $$;

create function public.finish_reset(p_invite uuid, p_claim uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t uuid;
begin
  update public.invites set used_at = now(), used_by = target_user
    where id = p_invite and claim_id = p_claim and kind = 'reset' and used_at is null and revoked_at is null
    returning target_user into t;
  if t is null then raise exception 'INVITE_INVALID'; end if;
  delete from auth.sessions where user_id = t;
end $$;

-- 초대 없이 만들어져 권한이 없는 계정이 이메일을 차지하고 있으면 비운다.
create function public.clear_orphan_account(p_email text) returns text
language plpgsql volatile security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users u join public.members m on m.user_id = u.id where lower(u.email) = lower(p_email)) then
    return 'member';
  end if;
  delete from auth.users where lower(email) = lower(p_email);
  return 'clear';
end $$;

revoke all on function public.peek_invite(text), public.claim_invite(text), public.release_invite(uuid, uuid),
  public.finish_invite(uuid, uuid, uuid, text), public.finish_reset(uuid, uuid), public.clear_orphan_account(text)
  from public, anon, authenticated;
grant execute on function public.peek_invite(text), public.claim_invite(text), public.release_invite(uuid, uuid),
  public.finish_invite(uuid, uuid, uuid, text), public.finish_reset(uuid, uuid), public.clear_orphan_account(text)
  to service_role;

-- ───────────── 이미지: 비공개 버킷. 지우기·덮어쓰기는 없다(옛 버전이 참조하므로).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wiki-images', 'wiki-images', false, 10485760, array['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
create policy "멤버만 위키 이미지를 본다" on storage.objects for select to authenticated
  using (bucket_id = 'wiki-images' and (select private.my_role()) is not null);
create policy "편집자가 위키 이미지를 올린다" on storage.objects for insert to authenticated
  with check (bucket_id = 'wiki-images' and (select private.my_role()) in ('owner', 'editor')
    and name ~ '^[0-9a-f-]{36}\.(png|jpg|gif|webp)$');
