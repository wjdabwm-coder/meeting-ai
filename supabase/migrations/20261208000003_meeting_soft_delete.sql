-- 회의록 삭제(소프트 삭제) 지원: meetings.deleted_at 추가
-- 원본 보존 원칙에 따라 삭제해도 데이터는 DB에 남고 목록에서만 사라진다.
-- 원본 삭제 차단 트리거는 그대로 유지된다.
-- 기존 UPDATE 정책(meetings_update_editor)이 deleted_at 변경도 허용한다.

alter table public.meetings
  add column if not exists deleted_at timestamptz;
