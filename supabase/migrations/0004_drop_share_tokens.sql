-- 0002 의 토큰 방식 공유는 0003 으로 대체되어 걷어낸다. 켜진 공유가 있으면 멈춘다.
do $$ begin
  if exists (select 1 from public.page_shares) then raise exception '켜진 공유가 있어 지우지 않습니다.'; end if;
end $$;
drop function public.get_shared_page(text);
drop table public.share_tokens;
drop table public.page_shares;
drop function private.issue_share_token();
