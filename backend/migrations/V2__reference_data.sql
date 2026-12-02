-- Reference data needed in every environment (not demo data); same ids and values as the MySQL
-- migrations V1.16 (plans, licence rule defaults) and V1.17 (towns).

INSERT INTO plan (id, code, name, price, max_students, sms_per_month, max_branches, created_at, updated_at) VALUES
    ('0190f1a0-0000-7000-8000-000000000001', 'starter', 'Starter',       4900.00,   60,  300,    1, now(), now()),
    ('0190f1a0-0000-7000-8000-000000000002', 'growth',  'Growth',        9900.00,  250, 1500,    2, now(), now()),
    ('0190f1a0-0000-7000-8000-000000000003', 'multi',   'Multi-branch', 19900.00, NULL, 6000, NULL, now(), now());

INSERT INTO licence_rule (id, rule_key, rule_value, cls, school_id, effective_from, created_at, updated_at) VALUES
    ('0190f1a0-0000-7000-8000-000000000101', 'medicalValidMonths',        6, NULL, NULL, '2020-01-01', now(), now()),
    ('0190f1a0-0000-7000-8000-000000000102', 'permitValidMonths',        18, NULL, NULL, '2020-01-01', now(), now()),
    ('0190f1a0-0000-7000-8000-000000000103', 'minWaitAfterPermitMonths',  3, NULL, NULL, '2020-01-01', now(), now()),
    ('0190f1a0-0000-7000-8000-000000000104', 'minAgeTrial',              18, NULL, NULL, '2020-01-01', now(), now()),
    ('0190f1a0-0000-7000-8000-000000000105', 'minAgeWritten',            17, NULL, NULL, '2020-01-01', now(), now()),
    ('0190f1a0-0000-7000-8000-000000000106', 'writtenRetakeFee',        100, NULL, NULL, '2020-01-01', now(), now()),
    ('0190f1a0-0000-7000-8000-000000000107', 'maxWrittenAttempts',        3, NULL, NULL, '2020-01-01', now(), now()),
    ('0190f1a0-0000-7000-8000-000000000108', 'noviceMonthlyCap',         40, NULL, NULL, '2020-01-01', now(), now());

INSERT INTO town (name, district, area, searchable, sort) VALUES
    ('Nugegoda',   'Colombo',    'colombo-south', TRUE,  1),
    ('Maharagama', 'Colombo',    'colombo-south', TRUE,  2),
    ('Kottawa',    'Colombo',    'colombo-south', FALSE, 3),
    ('Kelaniya',   'Gampaha',    'gampaha',       TRUE,  4),
    ('Negombo',    'Gampaha',    'gampaha',       TRUE,  5),
    ('Kadawatha',  'Gampaha',    'gampaha',       FALSE, 6),
    ('Peliyagoda', 'Gampaha',    'gampaha',       FALSE, 7),
    ('Kandy',      'Kandy',      'kandy',         TRUE,  8),
    ('Kurunegala', 'Kurunegala', 'kurunegala',    TRUE,  9),
    ('Galle',      'Galle',      'galle',         TRUE, 10);
