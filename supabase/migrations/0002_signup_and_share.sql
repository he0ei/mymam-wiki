-- 승인제 회원가입과 문서별 공유 링크
-- 원칙은 그대로다: anon 은 어떤 테이블도 읽지 못한다. 공유 문서도 service_role 함수를 거쳐서만 나간다.

-- ───────────── 가입 신청
create table public.join_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now(),
  -- 소유자가 이 값을 정하는 순간이 승인이다. 소유자 역할은 신청으로 줄 수 없다.
  approved_role public.wiki_role check (approved_role in ('editor', 'viewer'))
);

-- 승인: 멤버로 올리고 신청을 지운다. 같은 이메일을 비우는 작업과 겹치지 않게 잠근다.
create function private.approve_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.approved_role is null then return null; end if;
  perform pg_advisory_xact_lock(hashtext('mymam-wiki:accounts'));
  insert into public.members (user_id, email, display_name, role)
    values (new.user_id, new.email, new.display_name, new.approved_role) on conflict (user_id) do nothing;
  delete from public.join_requests where user_id = new.user_id;
  return null;
end $$;
create trigger approve_request after update on public.join_requests
  for each row execute function private.approve_request();

-- 거절: 신청이 지워졌는데 멤버가 아니면 로그인 계정도 지운다.
create function private.drop_rejected() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users u where u.id = old.user_id
    and not exists (select 1 from public.members m where m.user_id = old.user_id);
  return null;
end $$;
create trigger drop_rejected after delete on public.join_requests
  for each row execute function private.drop_rejected();

alter table public.join_requests enable row level security;
revoke all on public.join_requests from public, anon, authenticated;
grant select, update (approved_role), delete on public.join_requests to authenticated;
grant all on public.join_requests to service_role;
create policy "본인 또는 소유자가 신청을 본다" on public.join_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select private.my_role()) = 'owner');
create policy "소유자만 승인한다" on public.join_requests for update to authenticated
  using ((select private.my_role()) = 'owner') with check ((select private.my_role()) = 'owner');
create policy "소유자만 거절한다" on public.join_requests for delete to authenticated
  using ((select private.my_role()) = 'owner');

-- 신청 횟수 제한용. IP 는 비밀 값으로 섞은 해시만 하루 동안 둔다.
create table private.signup_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  at timestamptz not null default now()
);
revoke all on private.signup_attempts from public, anon, authenticated;

-- 아래 두 함수는 signup Edge Function 의 service_role 만 부른다.
-- 제한은 이메일을 확인하기 전에 본다. 그래서 제한 응답으로는 가입 여부를 알 수 없다.
create function public.begin_signup(p_email text, p_ip text) returns text
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('mymam-wiki:accounts'));
  delete from private.signup_attempts where at < now() - interval '1 day';
  if (select count(*) from private.signup_attempts where at > now() - interval '1 hour') >= 30
     or (select count(*) from private.signup_attempts where at > now() - interval '1 hour' and ip_hash = p_ip) >= 5
     or (select count(*) from public.join_requests) >= 50 then
    return 'limited';
  end if;
  insert into private.signup_attempts (ip_hash) values (p_ip);
  -- 멤버도 신청자도 아닌 채 남은 계정은 비운다. 방금 만든 것은 처리 중일 수 있어 둔다.
  delete from auth.users u where lower(u.email) = lower(p_email) and u.created_at < now() - interval '5 minutes'
    and not exists (select 1 from public.members m where m.user_id = u.id)
    and not exists (select 1 from public.join_requests r where r.user_id = u.id);
  if exists (select 1 from auth.users where lower(email) = lower(p_email)) then return 'exists'; end if;
  return 'ok';
end $$;

create function public.finish_signup(p_user uuid, p_name text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('mymam-wiki:accounts'));
  if (select count(*) from public.join_requests) >= 50 then raise exception 'SIGNUP_LIMITED'; end if;
  insert into public.join_requests (user_id, email, display_name)
    select u.id, u.email, p_name from auth.users u where u.id = p_user;
  if not found then raise exception 'USER_MISSING'; end if;
end $$;

-- 초대 링크로 들어오는 이메일이 승인 대기 중이면 신청과 대기 계정을 비우고 초대를 따른다.
-- 승인과 동시에 일어나도 이미 멤버가 된 계정은 지우지 않는다.
create or replace function public.clear_orphan_account(p_email text) returns text
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('mymam-wiki:accounts'));
  if exists (select 1 from auth.users u join public.members m on m.user_id = u.id where lower(u.email) = lower(p_email)) then
    return 'member';
  end if;
  delete from auth.users where lower(email) = lower(p_email);
  return 'clear';
end $$;

-- ───────────── 문서별 공유 링크
-- 행이 있으면 공유 중이다. 토큰은 따로 두어 소유자만 읽는다.
create table public.page_shares (
  page_id uuid primary key references public.pages (id) on delete cascade,
  created_at timestamptz not null default now(),
  renewed_at timestamptz
);
create table public.share_tokens (
  page_id uuid primary key references public.page_shares (page_id) on delete cascade,
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{43}$')
);

-- 토큰은 서버가 만든다. 행을 고치면 새 토큰으로 바뀌고 이전 토큰은 바로 사라진다.
create function private.issue_share_token() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t text := translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_');
begin
  insert into public.share_tokens (page_id, token) values (new.page_id, t)
    on conflict (page_id) do update set token = excluded.token;
  return null;
end $$;
create trigger issue_share_token after insert or update on public.page_shares
  for each row execute function private.issue_share_token();

alter table public.page_shares enable row level security;
alter table public.share_tokens enable row level security;
revoke all on public.page_shares, public.share_tokens from public, anon, authenticated;
grant select, insert (page_id), update (renewed_at), delete on public.page_shares to authenticated;
grant select on public.share_tokens to authenticated;
grant all on public.page_shares, public.share_tokens to service_role;
create policy "멤버가 공유 상태를 본다" on public.page_shares for select to authenticated
  using ((select private.my_role()) is not null);
create policy "소유자만 공유를 켠다" on public.page_shares for insert to authenticated
  with check ((select private.my_role()) = 'owner');
create policy "소유자만 링크를 바꾼다" on public.page_shares for update to authenticated
  using ((select private.my_role()) = 'owner') with check ((select private.my_role()) = 'owner');
create policy "소유자만 공유를 끈다" on public.page_shares for delete to authenticated
  using ((select private.my_role()) = 'owner');
create policy "소유자만 공유 토큰을 본다" on public.share_tokens for select to authenticated
  using ((select private.my_role()) = 'owner');

-- share Edge Function 의 service_role 만 부른다. 그 페이지나 상위 페이지가 휴지통에 있으면 주지 않는다.
create function public.get_shared_page(p_token text)
returns table (page_id uuid, title text, icon text, props jsonb, content jsonb)
language sql stable security definer set search_path = '' as $$
  with recursive hit as (
    select p.* from public.share_tokens t join public.pages p on p.id = t.page_id where t.token = p_token
  ), up as (
    select h.id, h.parent_id, h.trashed_at from hit h
    union
    select p.id, p.parent_id, p.trashed_at from public.pages p join up on p.id = up.parent_id
  )
  select h.id, h.title, h.icon, h.props, h.content from hit h
  where not exists (select 1 from up where up.trashed_at is not null)
$$;

revoke all on all functions in schema private from public, anon;
revoke all on function private.approve_request(), private.drop_rejected(), private.issue_share_token() from authenticated;
revoke all on function public.begin_signup(text, text), public.finish_signup(uuid, text), public.get_shared_page(text), public.clear_orphan_account(text)
  from public, anon, authenticated;
grant execute on function public.begin_signup(text, text), public.finish_signup(uuid, text), public.get_shared_page(text), public.clear_orphan_account(text)
  to service_role;
