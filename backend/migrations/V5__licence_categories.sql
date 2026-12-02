-- Packages by DMT licence category (the back of the licence card): a package can prepare for several
-- categories ("car + motorcycle": B, A1, A). Existing packages get their class's categories.
ALTER TABLE training_package
    ADD COLUMN categories varchar(3)[] NOT NULL DEFAULT '{}',
    ADD CONSTRAINT ck_training_package_categories CHECK (categories <@ ARRAY['A1', 'A', 'B1', 'B', 'C1', 'C', 'CE', 'D1', 'D', 'DE', 'G1', 'G', 'J']::varchar(3)[]);

UPDATE training_package
   SET categories = CASE cls WHEN 'A' THEN ARRAY['A1', 'A'] WHEN 'B' THEN ARRAY['B'] WHEN 'B1' THEN ARRAY['B1'] ELSE ARRAY['C1'] END::varchar(3)[];

COMMENT ON COLUMN training_package.categories IS 'DMT licence categories the course prepares for; cls is the main vehicle lessons are booked in';

-- Heavy vehicles (lorries, buses): the applicant's light licence (B or B1) and since when they hold it.
ALTER TABLE enrolment
    ADD COLUMN prior_category varchar(3) NULL,
    ADD COLUMN prior_licence_date date NULL,
    ADD CONSTRAINT ck_enrolment_prior_category CHECK (prior_category IS NULL OR prior_category IN ('B', 'B1'));

-- Rule library: heavy licences from age 21, after holding a light licence for 2 years (Motor Traffic Act; NTMI).
ALTER TABLE licence_rule DROP CONSTRAINT ck_licence_rule_key;
ALTER TABLE licence_rule ADD CONSTRAINT ck_licence_rule_key CHECK (rule_key IN (
    'medicalValidMonths', 'permitValidMonths', 'minWaitAfterPermitMonths', 'minAgeTrial',
    'minAgeWritten', 'writtenRetakeFee', 'maxWrittenAttempts', 'noviceMonthlyCap',
    'minAgeHeavy', 'heavyPriorLicenceYears'));

INSERT INTO licence_rule (id, rule_key, rule_value, cls, school_id, effective_from, created_at, updated_at) VALUES
    ('0190f1a0-0000-7000-8000-000000000109', 'minAgeHeavy',            21, NULL, NULL, '2020-01-01', now(), now()),
    ('0190f1a0-0000-7000-8000-000000000110', 'heavyPriorLicenceYears',  2, NULL, NULL, '2020-01-01', now(), now());
