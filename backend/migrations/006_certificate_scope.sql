-- Certificates for all of a volunteer's contributions (backlog item 27b). SHARED SCHEMA CHANGE: run on the Neon dev
-- branch first, then production. Safe to run twice.
-- project_id NULL = covers every project. period = 'all' or a year such as '2026'.
-- snapshot keeps the name, activities and skills as issued, so a certificate never changes after it is generated.
ALTER TABLE certificate ALTER COLUMN project_id DROP NOT NULL;
ALTER TABLE certificate ADD COLUMN IF NOT EXISTS period   VARCHAR(12) NOT NULL DEFAULT 'all';
ALTER TABLE certificate ADD COLUMN IF NOT EXISTS snapshot JSONB;

-- UNIQUE (user_id, project_id) does not cover NULL, so one overall certificate per volunteer and period is enforced here
CREATE UNIQUE INDEX IF NOT EXISTS uq_certificate_overall ON certificate (user_id, period) WHERE project_id IS NULL;
