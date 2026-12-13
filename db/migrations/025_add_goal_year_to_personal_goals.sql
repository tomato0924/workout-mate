-- 개인 목표에 연도(goal_year) 추가
-- 목적: 연말에 세운 내년 목표를 "예약"해 두고, 새해(한국 시간 1월 1일)부터 적용되도록 함
-- 규칙: 종목·기간별로 "올해 이하 연도 중 가장 최근 goal_year" 목표를 사용 (새해 목표가 없으면 이전 목표가 이어짐)
-- 기존 코드(goal_year를 모르는 버전)도 기본값 덕분에 그대로 동작하므로, 코드 배포 전에 실행해도 안전함

-- 1) 열 추가 후 기존 목표는 모두 올해(한국 시간 기준, 2026)로 지정
ALTER TABLE personal_goals ADD COLUMN IF NOT EXISTS goal_year integer;

UPDATE personal_goals
SET goal_year = EXTRACT(YEAR FROM (now() AT TIME ZONE 'Asia/Seoul'))::int
WHERE goal_year IS NULL;

ALTER TABLE personal_goals
    ALTER COLUMN goal_year SET DEFAULT EXTRACT(YEAR FROM (now() AT TIME ZONE 'Asia/Seoul'))::int,
    ALTER COLUMN goal_year SET NOT NULL;

-- 2) 중복 금지 규칙: (사용자, 종목, 기간) → (사용자, 종목, 기간, 연도)
--    012에서 이름 없이 만든 unique 제약의 기본 이름은 아래와 같음.
--    이름이 다르면 맨 아래 확인용 쿼리로 실제 이름을 찾아 바꿔서 실행
ALTER TABLE personal_goals
    DROP CONSTRAINT IF EXISTS personal_goals_user_id_activity_type_period_type_key;

ALTER TABLE personal_goals
    ADD CONSTRAINT personal_goals_user_activity_period_year_key
    UNIQUE (user_id, activity_type, period_type, goal_year);

-- RLS 정책은 user_id 기준이라 변경 없음

-- 확인용 (실행 후 unique 제약이 personal_goals_user_activity_period_year_key 하나만 있어야 함)
-- SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
-- WHERE conrelid = 'personal_goals'::regclass AND contype = 'u';
