-- 새 역할 "편집 + 템플릿". 편집 권한 전부에 양식과 화면 디자인 수정이 더해진다.
-- 새 enum 값은 같은 트랜잭션에서 쓸 수 없어 이 파일에는 값 추가만 둔다.
alter type public.wiki_role add value if not exists 'designer' before 'editor';
