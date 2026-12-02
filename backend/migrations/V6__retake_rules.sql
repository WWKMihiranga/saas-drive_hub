-- Failed written tests and trials: waiting period before a re-sit, attempt limit for the trial and the
-- trial re-sit fee (DMT practice; values are platform defaults the admin can change in the rule library).
ALTER TABLE licence_rule DROP CONSTRAINT ck_licence_rule_key;
ALTER TABLE licence_rule ADD CONSTRAINT ck_licence_rule_key CHECK (rule_key IN (
    'medicalValidMonths', 'permitValidMonths', 'minWaitAfterPermitMonths', 'minAgeTrial',
    'minAgeWritten', 'writtenRetakeFee', 'maxWrittenAttempts', 'noviceMonthlyCap',
    'minAgeHeavy', 'heavyPriorLicenceYears',
    'writtenRetakeWaitDays', 'trialRetakeWaitDays', 'maxTrialAttempts', 'trialRetakeFee'));

INSERT INTO licence_rule (id, rule_key, rule_value, cls, school_id, effective_from, created_at, updated_at) VALUES
    ('0190f1a0-0000-7000-8000-000000000111', 'writtenRetakeWaitDays', 14, NULL, NULL, '2020-01-01', now(), now()),
    ('0190f1a0-0000-7000-8000-000000000112', 'trialRetakeWaitDays',   14, NULL, NULL, '2020-01-01', now(), now()),
    ('0190f1a0-0000-7000-8000-000000000113', 'maxTrialAttempts',       3, NULL, NULL, '2020-01-01', now(), now()),
    ('0190f1a0-0000-7000-8000-000000000114', 'trialRetakeFee',      1000, NULL, NULL, '2020-01-01', now(), now());
