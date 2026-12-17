-- 새 문서 양식과 화면 디자인. 기존 pages, page_versions 의 내용은 건드리지 않는다.

-- ───────────── 새 역할을 기존 편집 권한에 넣는다
alter policy "편집자가 페이지를 만든다" on public.pages
  with check ((select private.my_role()) in ('owner', 'designer', 'editor'));
alter policy "편집자가 페이지를 고친다" on public.pages
  using ((select private.my_role()) in ('owner', 'designer', 'editor')) with check ((select private.my_role()) in ('owner', 'designer', 'editor'));
alter policy "편집자가 위키 이미지를 올린다" on storage.objects
  with check (bucket_id = 'wiki-images' and (select private.my_role()) in ('owner', 'designer', 'editor')
    and name ~ '^[0-9a-f-]{36}\.(png|jpg|gif|webp)$');
alter table public.join_requests drop constraint join_requests_approved_role_check;
alter table public.join_requests add constraint join_requests_approved_role_check
  check (approved_role in ('designer', 'editor', 'viewer'));

-- ───────────── 새 문서 양식. 새 문서는 내용을 복사해 시작하므로 양식과 문서는 이어져 있지 않다.
create table public.page_templates (
  id uuid primary key default gen_random_uuid(),
  position double precision not null default 0,
  title text not null default '' check (char_length(title) <= 200),
  icon text not null default 'file' check (icon ~ '^[a-z0-9-]{1,40}$'),
  props jsonb not null default '[]' check (jsonb_typeof(props) = 'array' and octet_length(props::text) <= 50000),
  content jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'
    check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 2000000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text
);

-- ───────────── 화면 디자인. 한 줄만 있고, 비어 있는 값은 기본 모습이다. 정해진 형식만 받는다.
create table public.wiki_design (
  id boolean primary key default true check (id),
  accent text check (accent ~ '^#[0-9a-f]{6}$'),
  ink text check (ink ~ '^#[0-9a-f]{6}$'),
  font_size smallint check (font_size between 14 and 20),
  width smallint check (width between 640 and 1200),
  name text check (char_length(name) between 1 and 30 and name = btrim(name) and name !~ '[[:cntrl:]<>]'),
  logo text check (logo ~ '^[0-9a-f-]{36}\.(png|jpg|gif|webp)$'),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text
);
insert into public.wiki_design default values;

-- 고친 사람과 시각, 버전은 서버가 정한다.
create function private.stamp_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'page_templates' then
    new.version := case when tg_op = 'INSERT' then 1 else old.version + 1 end;
  end if;
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  new.updated_by_name := (select display_name from public.members where user_id = (select auth.uid()));
  return new;
end $$;
revoke all on function private.stamp_write() from public, anon, authenticated;
create trigger stamp_write before insert or update on public.page_templates
  for each row execute function private.stamp_write();
create trigger stamp_write before update on public.wiki_design
  for each row execute function private.stamp_write();

alter table public.page_templates enable row level security;
alter table public.wiki_design enable row level security;
revoke all on public.page_templates, public.wiki_design from public, anon, authenticated;
grant select, insert (id, position, title, icon, props, content), update (position, title, icon, props, content), delete
  on public.page_templates to authenticated;
grant select, update (accent, ink, font_size, width, name, logo) on public.wiki_design to authenticated;
grant all on public.page_templates, public.wiki_design to service_role;

create policy "편집자가 양식을 본다" on public.page_templates for select to authenticated
  using ((select private.my_role()) in ('owner', 'designer', 'editor'));
create policy "템플릿 권한자가 양식을 만든다" on public.page_templates for insert to authenticated
  with check ((select private.my_role()) in ('owner', 'designer'));
create policy "템플릿 권한자가 양식을 고친다" on public.page_templates for update to authenticated
  using ((select private.my_role()) in ('owner', 'designer')) with check ((select private.my_role()) in ('owner', 'designer'));
create policy "템플릿 권한자가 양식을 지운다" on public.page_templates for delete to authenticated
  using ((select private.my_role()) in ('owner', 'designer'));

create policy "멤버가 디자인을 본다" on public.wiki_design for select to authenticated
  using ((select private.my_role()) is not null);
create policy "템플릿 권한자가 디자인을 고친다" on public.wiki_design for update to authenticated
  using ((select private.my_role()) in ('owner', 'designer')) with check ((select private.my_role()) in ('owner', 'designer'));

-- ───────────── 시작용 양식
insert into public.page_templates (position, title, icon, props, content) values
(1, '사용 가이드', 'book', $json$[{"key":"메뉴 위치","type":"text","value":""},{"key":"대상","type":"tags","value":[]},{"key":"최종 확인","type":"date","value":""},{"key":"분류","type":"tags","value":[{"text":"가이드","tone":"purple"}]}]$json$,
$json${"type":"doc","content":[{"type":"toc"},{"type":"callout","attrs":{"icon":"info","tone":"purple"},"content":[{"type":"paragraph","content":[{"type":"text","text":"누가 언제 쓰는 기능인지 한두 문장으로 적어 주세요."}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"한눈에 보기"}]},{"type":"flow","content":[{"type":"flowStep","content":[{"type":"paragraph","content":[{"type":"text","text":"1. 첫 단계"}]}]},{"type":"flowStep","content":[{"type":"paragraph","content":[{"type":"text","text":"2. 다음 단계"}]}]},{"type":"flowStep","content":[{"type":"paragraph","content":[{"type":"text","text":"3. 마지막 단계"}]}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"사용 방법"}]},{"type":"paragraph","content":[{"type":"text","text":"화면 캡처를 넣고, 캡처의 번호에 맞춰 설명을 적어 주세요."}]},{"type":"orderedList","attrs":{"start":1,"type":null,"variant":"legend"},"content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"첫 번째 항목 설명"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"두 번째 항목 설명"}]}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"항목 설명"}]},{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableHeader","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph","content":[{"type":"text","text":"항목"}]}]},{"type":"tableHeader","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph","content":[{"type":"text","text":"설명"}]}]},{"type":"tableHeader","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph","content":[{"type":"text","text":"비고"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]},{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]},{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]}]},{"type":"tableRow","content":[{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]},{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]},{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"확인할 것"}]},{"type":"taskList","content":[{"type":"taskItem","attrs":{"checked":false},"content":[{"type":"paragraph","content":[{"type":"text","text":"마치기 전에 확인할 내용"}]}]},{"type":"taskItem","attrs":{"checked":false},"content":[{"type":"paragraph","content":[{"type":"text","text":"한 번 더 확인할 내용"}]}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"함께 보기"}]},{"type":"paragraph","attrs":{"variant":"note"},"content":[{"type":"text","text":"관련 문서를 @ 로 연결해 주세요."}]}]}$json$),
(2, '정책서', 'policy', $json$[{"key":"적용 범위","type":"text","value":""},{"key":"상태","type":"tags","value":[{"text":"작성 중","tone":"gray"}]},{"key":"최종 확인","type":"date","value":""}]$json$,
$json${"type":"doc","content":[{"type":"callout","attrs":{"icon":"info","tone":"purple"},"content":[{"type":"paragraph","content":[{"type":"text","text":"이 정책으로 정하는 내용을 한두 문장으로 적어 주세요."}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"목적"}]},{"type":"paragraph"},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"적용 대상"}]},{"type":"paragraph"},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"기준"}]},{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableHeader","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph","content":[{"type":"text","text":"구분"}]}]},{"type":"tableHeader","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph","content":[{"type":"text","text":"기준"}]}]},{"type":"tableHeader","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph","content":[{"type":"text","text":"비고"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]},{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]},{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]}]},{"type":"tableRow","content":[{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]},{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]},{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]}]},{"type":"tableRow","content":[{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]},{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]},{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"예외"}]},{"type":"paragraph"},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"변경 이력"}]},{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableHeader","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph","content":[{"type":"text","text":"날짜"}]}]},{"type":"tableHeader","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph","content":[{"type":"text","text":"바뀐 내용"}]}]},{"type":"tableHeader","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph","content":[{"type":"text","text":"작성자"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]},{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]},{"type":"tableCell","attrs":{"colspan":1,"rowspan":1,"colwidth":null},"content":[{"type":"paragraph"}]}]}]},{"type":"paragraph","attrs":{"variant":"note"},"content":[{"type":"text","text":"기준이 바뀌면 변경 이력에 먼저 남겨 주세요."}]}]}$json$);
