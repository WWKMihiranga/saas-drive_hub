-- In-app notifications (the bell): what a notice is about, so the app can show an icon and link to
-- the right page, and a dedupe key so a reminder job creates each notice once (like the SMS outbox).
ALTER TABLE notice
    ADD COLUMN kind varchar(20) NOT NULL DEFAULT 'general',
    ADD COLUMN dedupe_key varchar(200) NULL,
    ADD CONSTRAINT ck_notice_kind CHECK (kind IN ('general', 'exam', 'lesson', 'deadline', 'trial', 'payment', 'vehicle', 'instructor')),
    ADD CONSTRAINT uq_notice_dedupe UNIQUE (dedupe_key);

COMMENT ON COLUMN notice.dedupe_key IS 'a notice with the same key is never created twice (reminder jobs)';
