-- 보기는 문서 주소를 아는 사람 누구나, 편집은 승인받은 멤버만.
-- anon 에게는 여전히 어떤 표도 열지 않는다. share 함수가 문서 ID 하나를 받아 그 문서만 내보낸다.

-- 행이 있으면 그 문서는 멤버만 볼 수 있다. 없는 것이 기본(링크로 보기)이다.
create table public.member_only_pages (
  page_id uuid primary key references public.pages (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.member_only_pages enable row level security;
revoke all on public.member_only_pages from public, anon, authenticated;
grant select, insert (page_id), delete on public.member_only_pages to authenticated;
grant all on public.member_only_pages to service_role;
create policy "멤버가 공개 범위를 본다" on public.member_only_pages for select to authenticated
  using ((select private.my_role()) is not null);
create policy "소유자만 멤버 전용으로 바꾼다" on public.member_only_pages for insert to authenticated
  with check ((select private.my_role()) = 'owner');
create policy "소유자만 멤버 전용을 푼다" on public.member_only_pages for delete to authenticated
  using ((select private.my_role()) = 'owner');

-- 없는 문서, 멤버 전용, 휴지통(상위 포함)은 모두 똑같이 0건이다.
create function public.get_public_page(p_id uuid)
returns table (title text, icon text, props jsonb, content jsonb)
language sql stable security definer set search_path = '' as $$
  with recursive up as (
    select p.id, p.parent_id, p.trashed_at from public.pages p where p.id = p_id
    union
    select p.id, p.parent_id, p.trashed_at from public.pages p join up on p.id = up.parent_id
  )
  select p.title, p.icon, p.props, p.content from public.pages p
  where p.id = p_id
    and not exists (select 1 from public.member_only_pages m where m.page_id = p_id)
    and not exists (select 1 from up where up.trashed_at is not null)
$$;
revoke all on function public.get_public_page(uuid) from public, anon, authenticated;
grant execute on function public.get_public_page(uuid) to service_role;
