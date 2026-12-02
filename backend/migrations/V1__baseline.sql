-- DriveHub LK schema for PostgreSQL: the final state of the MySQL migrations V1.01-V1.28 of the
-- Spring backend, with the same tables, columns, defaults, constraint names and indexes.
--
-- Type mapping: BINARY(16) -> uuid, DATETIME(6) -> timestamptz(6) (UTC instants), TINYINT -> smallint,
-- JSON -> jsonb, MEDIUMTEXT -> text. Columns that MySQL compared case-insensitively because of its
-- utf8mb4_0900_ai_ci collation and that hold user-typed text (emails, slugs, DMT numbers, town
-- names) are citext, so lookups and uniqueness behave as before.
-- MySQL's generated `school_key` column (a work-around for nullable unique keys) is replaced by
-- UNIQUE NULLS NOT DISTINCT (PostgreSQL 15+).
-- Foreign keys are DEFERRABLE INITIALLY DEFERRED: they are checked when the transaction commits, so
-- the order in which one transaction inserts related rows doesn't matter (Hibernate ordered its
-- inserts itself); a missing parent still fails the transaction.

CREATE EXTENSION IF NOT EXISTS citext;

-- ============================================================================================
-- identity
-- ============================================================================================

CREATE TABLE user_account (
    id             uuid           NOT NULL,
    phone          varchar(16)    NULL,
    email          citext         NULL,
    password_hash  varchar(100)   NULL,
    totp_secret    bytea          NULL,
    display_name   varchar(120)   NOT NULL,
    locale         varchar(2)     NOT NULL DEFAULT 'si',
    status         varchar(20)    NOT NULL DEFAULT 'active',
    last_login_at  timestamptz(6) NULL,
    created_at     timestamptz(6) NOT NULL,
    updated_at     timestamptz(6) NOT NULL,
    version        bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_user_account PRIMARY KEY (id),
    CONSTRAINT uk_user_account_phone UNIQUE (phone),
    CONSTRAINT uk_user_account_email UNIQUE (email),
    CONSTRAINT ck_user_account_email_length CHECK (char_length(email) <= 254),
    CONSTRAINT ck_user_account_locale CHECK (locale IN ('en', 'si', 'ta')),
    CONSTRAINT ck_user_account_status CHECK (status IN ('active', 'disabled')),
    CONSTRAINT ck_user_account_login CHECK (phone IS NOT NULL OR email IS NOT NULL)
);
COMMENT ON COLUMN user_account.phone IS 'E.164, e.g. +94771234567';
COMMENT ON COLUMN user_account.password_hash IS 'platform admins only; others sign in by OTP';

CREATE TABLE otp_challenge (
    id            uuid           NOT NULL,
    phone         varchar(16)    NOT NULL,
    purpose       varchar(20)    NOT NULL,
    code_hash     varchar(100)   NOT NULL,
    attempts      smallint       NOT NULL DEFAULT 0,
    expires_at    timestamptz(6) NOT NULL,
    consumed_at   timestamptz(6) NULL,
    requested_ip  varchar(45)    NULL,
    created_at    timestamptz(6) NOT NULL,
    CONSTRAINT pk_otp_challenge PRIMARY KEY (id),
    CONSTRAINT ck_otp_challenge_purpose CHECK (purpose IN ('login', 'enrol', 'claim'))
);
CREATE INDEX ix_otp_challenge_phone ON otp_challenge (phone, created_at);

CREATE TABLE refresh_token (
    id           uuid           NOT NULL,
    user_id      uuid           NOT NULL,
    token_hash   char(64)       NOT NULL,
    family_id    uuid           NOT NULL,
    device       varchar(120)   NULL,
    expires_at   timestamptz(6) NOT NULL,
    revoked_at   timestamptz(6) NULL,
    created_at   timestamptz(6) NOT NULL,
    CONSTRAINT pk_refresh_token PRIMARY KEY (id),
    CONSTRAINT uk_refresh_token_hash UNIQUE (token_hash),
    CONSTRAINT fk_refresh_token_user FOREIGN KEY (user_id) REFERENCES user_account (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX ix_refresh_token_user ON refresh_token (user_id);
CREATE INDEX ix_refresh_token_family ON refresh_token (family_id);
COMMENT ON COLUMN refresh_token.token_hash IS 'SHA-256 hex of the opaque token';
COMMENT ON COLUMN refresh_token.family_id IS 'rotation family; reuse of a rotated token revokes the family';

-- ============================================================================================
-- platform: subscription plans, "Book a demo" leads, licence rule library
-- ============================================================================================

CREATE TABLE plan (
    id             uuid           NOT NULL,
    code           varchar(20)    NOT NULL,
    name           varchar(60)    NOT NULL,
    price          numeric(12,2)  NOT NULL,
    max_students   integer        NULL,
    sms_per_month  integer        NOT NULL,
    max_branches   integer        NULL,
    created_at     timestamptz(6) NOT NULL,
    updated_at     timestamptz(6) NOT NULL,
    version        bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_plan PRIMARY KEY (id),
    CONSTRAINT uk_plan_code UNIQUE (code),
    CONSTRAINT ck_plan_code CHECK (code IN ('starter', 'growth', 'multi'))
);
COMMENT ON COLUMN plan.price IS 'LKR per month';
COMMENT ON COLUMN plan.max_students IS 'NULL = unlimited';
COMMENT ON COLUMN plan.max_branches IS 'NULL = unlimited';

CREATE TABLE sales_lead (
    id          uuid           NOT NULL,
    name        varchar(120)   NOT NULL,
    school      varchar(160)   NOT NULL,
    phone       varchar(16)    NOT NULL,
    town        varchar(80)    NOT NULL,
    status      varchar(20)    NOT NULL DEFAULT 'new',
    note        varchar(500)   NULL,
    created_at  timestamptz(6) NOT NULL,
    updated_at  timestamptz(6) NOT NULL,
    version     bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_sales_lead PRIMARY KEY (id),
    CONSTRAINT ck_sales_lead_status CHECK (status IN ('new', 'contacted', 'converted', 'closed'))
);
CREATE INDEX ix_sales_lead_created ON sales_lead (created_at);
COMMENT ON COLUMN sales_lead.note IS 'admin follow-up note';

-- ============================================================================================
-- tenancy: schools (tenants), their branches, settings and staff roster
-- ============================================================================================

CREATE TABLE school (
    id                  uuid           NOT NULL,
    slug                citext         NOT NULL,
    name                varchar(160)   NOT NULL,
    tagline             varchar(200)   NOT NULL DEFAULT '',
    about               text           NULL,
    town                varchar(80)    NOT NULL,
    district            varchar(80)    NOT NULL,
    dmt_reg             citext         NOT NULL,
    verified            boolean        NOT NULL DEFAULT FALSE,
    status              varchar(20)    NOT NULL DEFAULT 'pending',
    rating              numeric(2,1)   NOT NULL DEFAULT 0,
    review_count        integer        NOT NULL DEFAULT 0,
    pass_rate           smallint       NOT NULL DEFAULT 0,
    years_active        smallint       NOT NULL DEFAULT 0,
    female_instructors  boolean        NOT NULL DEFAULT FALSE,
    phone               varchar(20)    NOT NULL,
    monogram            varchar(3)     NOT NULL,
    hue                 smallint       NOT NULL DEFAULT 45,
    plan_id             uuid           NOT NULL,
    applied_at          timestamptz(6) NULL,
    approved_at         timestamptz(6) NULL,
    created_at          timestamptz(6) NOT NULL,
    updated_at          timestamptz(6) NOT NULL,
    version             bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_school PRIMARY KEY (id),
    CONSTRAINT uk_school_slug UNIQUE (slug),
    CONSTRAINT uk_school_dmt_reg UNIQUE (dmt_reg),
    CONSTRAINT fk_school_plan FOREIGN KEY (plan_id) REFERENCES plan (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_school_slug_length CHECK (char_length(slug) <= 80),
    CONSTRAINT ck_school_dmt_reg_length CHECK (char_length(dmt_reg) <= 40),
    CONSTRAINT ck_school_status CHECK (status IN ('active', 'pending', 'suspended', 'rejected')),
    CONSTRAINT ck_school_pass_rate CHECK (pass_rate BETWEEN 0 AND 100),
    CONSTRAINT ck_school_rating CHECK (rating BETWEEN 0 AND 5)
);
CREATE INDEX ix_school_status_town ON school (status, town);
CREATE INDEX ix_school_plan ON school (plan_id);
COMMENT ON COLUMN school.dmt_reg IS 'DMT registration number';
COMMENT ON COLUMN school.rating IS 'average of published reviews';
COMMENT ON COLUMN school.pass_rate IS 'first-try pass %, 0-100';

CREATE TABLE school_language (
    school_id uuid       NOT NULL,
    locale    varchar(2) NOT NULL,
    sort      integer    NOT NULL DEFAULT 0,
    CONSTRAINT pk_school_language PRIMARY KEY (school_id, locale),
    CONSTRAINT fk_school_language_school FOREIGN KEY (school_id) REFERENCES school (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_school_language CHECK (locale IN ('en', 'si', 'ta'))
);

CREATE TABLE school_class (
    school_id uuid       NOT NULL,
    cls       varchar(3) NOT NULL,
    sort      integer    NOT NULL DEFAULT 0,
    CONSTRAINT pk_school_class PRIMARY KEY (school_id, cls),
    CONSTRAINT fk_school_class_school FOREIGN KEY (school_id) REFERENCES school (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_school_class CHECK (cls IN ('A', 'B', 'B1', 'C'))
);
CREATE INDEX ix_school_class_cls ON school_class (cls);

CREATE TABLE school_photo (
    school_id uuid        NOT NULL,
    sort      smallint    NOT NULL,
    photo_key varchar(60) NOT NULL,
    CONSTRAINT pk_school_photo PRIMARY KEY (school_id, sort),
    CONSTRAINT fk_school_photo_school FOREIGN KEY (school_id) REFERENCES school (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);
COMMENT ON COLUMN school_photo.photo_key IS 'key into the frontend photo library (src/lib/media.ts) or a stored file id';

CREATE TABLE branch (
    id          uuid           NOT NULL,
    school_id   uuid           NOT NULL,
    name        varchar(120)   NOT NULL,
    address     varchar(200)   NOT NULL,
    town        varchar(80)    NOT NULL,
    lat         numeric(9,6)   NOT NULL,
    lon         numeric(9,6)   NOT NULL,
    hours       varchar(120)   NOT NULL DEFAULT '',
    created_at  timestamptz(6) NOT NULL,
    updated_at  timestamptz(6) NOT NULL,
    version     bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_branch PRIMARY KEY (id),
    CONSTRAINT fk_branch_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX ix_branch_school ON branch (school_id);
CREATE INDEX ix_branch_town ON branch (town);

-- One row per school. Replaces the UI's hard-coded CUTOFF_H = 12, 30 % deposit and the
-- 25k / 30k / 40k balance limits with a single per-school value.
CREATE TABLE school_settings (
    school_id               uuid           NOT NULL,
    cancel_cutoff_hours     smallint       NOT NULL DEFAULT 12,
    deposit_percent         smallint       NOT NULL DEFAULT 30,
    deposit_round_to        numeric(12,2)  NOT NULL DEFAULT 500,
    booking_balance_limit   numeric(12,2)  NOT NULL DEFAULT 25000,
    lesson_minutes          smallint       NOT NULL DEFAULT 60,
    closed_weekdays         varchar(20)    NOT NULL DEFAULT '7',
    max_instalments         smallint       NOT NULL DEFAULT 3,
    created_at              timestamptz(6) NOT NULL,
    updated_at              timestamptz(6) NOT NULL,
    version                 bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_school_settings PRIMARY KEY (school_id),
    CONSTRAINT fk_school_settings_school FOREIGN KEY (school_id) REFERENCES school (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_school_settings_cutoff CHECK (cancel_cutoff_hours BETWEEN 0 AND 72),
    CONSTRAINT ck_school_settings_deposit CHECK (deposit_percent BETWEEN 0 AND 100),
    CONSTRAINT ck_school_settings_lesson CHECK (lesson_minutes BETWEEN 15 AND 240)
);
COMMENT ON COLUMN school_settings.booking_balance_limit IS 'unpaid balance above this blocks new lessons';
COMMENT ON COLUMN school_settings.closed_weekdays IS 'ISO weekdays, comma separated; 7 = Sunday';

CREATE TABLE staff_member (
    id            uuid           NOT NULL,
    school_id     uuid           NOT NULL,
    user_id       uuid           NULL,
    display_name  varchar(120)   NOT NULL,
    phone         varchar(16)    NULL,
    role          varchar(20)    NOT NULL,
    active        boolean        NOT NULL DEFAULT TRUE,
    created_at    timestamptz(6) NOT NULL,
    updated_at    timestamptz(6) NOT NULL,
    version       bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_staff_member PRIMARY KEY (id),
    CONSTRAINT uk_staff_member_user UNIQUE (school_id, user_id),
    CONSTRAINT fk_staff_member_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT fk_staff_member_user FOREIGN KEY (user_id) REFERENCES user_account (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_staff_member_role CHECK (role IN ('owner', 'front_desk', 'accountant', 'instructor'))
);
CREATE INDEX ix_staff_member_school ON staff_member (school_id);
COMMENT ON COLUMN staff_member.user_id IS 'NULL until the invite is accepted';

-- Resolution: most specific row wins: (school + class) > school > class > platform default,
-- then the latest effective_from that is not in the future.
CREATE TABLE licence_rule (
    id              uuid           NOT NULL,
    rule_key        varchar(40)    NOT NULL,
    rule_value      numeric(12,2)  NOT NULL,
    cls             varchar(3)     NULL,
    school_id       uuid           NULL,
    effective_from  date           NOT NULL,
    created_at      timestamptz(6) NOT NULL,
    updated_at      timestamptz(6) NOT NULL,
    version         bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_licence_rule PRIMARY KEY (id),
    CONSTRAINT fk_licence_rule_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_licence_rule_key CHECK (rule_key IN (
        'medicalValidMonths', 'permitValidMonths', 'minWaitAfterPermitMonths', 'minAgeTrial',
        'minAgeWritten', 'writtenRetakeFee', 'maxWrittenAttempts', 'noviceMonthlyCap')),
    CONSTRAINT ck_licence_rule_cls CHECK (cls IS NULL OR cls IN ('A', 'B', 'B1', 'C'))
);
CREATE INDEX ix_licence_rule_lookup ON licence_rule (rule_key, effective_from);
CREATE INDEX ix_licence_rule_school ON licence_rule (school_id);

-- ============================================================================================
-- instructors: people who teach, their DMT instructor licence, weekly hours and leave
-- ============================================================================================

CREATE TABLE instructor (
    id              uuid           NOT NULL,
    school_id       uuid           NOT NULL,
    branch_id       uuid           NOT NULL,
    user_id         uuid           NULL,
    name            varchar(120)   NOT NULL,
    gender          varchar(6)     NOT NULL,
    phone           varchar(16)    NULL,
    licence_no      varchar(30)    NOT NULL,
    licence_expiry  date           NOT NULL,
    rating          numeric(2,1)   NOT NULL DEFAULT 0,
    years           smallint       NOT NULL DEFAULT 0,
    active          boolean        NOT NULL DEFAULT TRUE,
    created_at      timestamptz(6) NOT NULL,
    updated_at      timestamptz(6) NOT NULL,
    version         bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_instructor PRIMARY KEY (id),
    CONSTRAINT uk_instructor_licence UNIQUE (licence_no),
    CONSTRAINT fk_instructor_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_instructor_branch FOREIGN KEY (branch_id) REFERENCES branch (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_instructor_user FOREIGN KEY (user_id) REFERENCES user_account (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_instructor_gender CHECK (gender IN ('female', 'male'))
);
CREATE INDEX ix_instructor_school ON instructor (school_id);

CREATE TABLE instructor_language (
    instructor_id uuid       NOT NULL,
    locale        varchar(2) NOT NULL,
    sort          integer    NOT NULL DEFAULT 0,
    CONSTRAINT pk_instructor_language PRIMARY KEY (instructor_id, locale),
    CONSTRAINT fk_instructor_language FOREIGN KEY (instructor_id) REFERENCES instructor (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_instructor_language CHECK (locale IN ('en', 'si', 'ta'))
);

CREATE TABLE instructor_class (
    instructor_id uuid       NOT NULL,
    cls           varchar(3) NOT NULL,
    sort          integer    NOT NULL DEFAULT 0,
    CONSTRAINT pk_instructor_class PRIMARY KEY (instructor_id, cls),
    CONSTRAINT fk_instructor_class FOREIGN KEY (instructor_id) REFERENCES instructor (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_instructor_class CHECK (cls IN ('A', 'B', 'B1', 'C'))
);

-- Open weekly windows, in business time (Asia/Colombo). The UI's grid (Early 6-9, Morning 9-12,
-- Afternoon 1-4, Evening 4-7) is stored as one row per open cell. Booking must fall inside an
-- open window (approved decision: availability is enforced).
CREATE TABLE instructor_availability (
    id             uuid     NOT NULL,
    instructor_id  uuid     NOT NULL,
    weekday        smallint NOT NULL,
    start_time     time     NOT NULL,
    end_time       time     NOT NULL,
    CONSTRAINT pk_instructor_availability PRIMARY KEY (id),
    CONSTRAINT uk_instructor_availability UNIQUE (instructor_id, weekday, start_time),
    CONSTRAINT fk_instructor_availability FOREIGN KEY (instructor_id) REFERENCES instructor (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_instructor_availability_day CHECK (weekday BETWEEN 1 AND 7),
    CONSTRAINT ck_instructor_availability_time CHECK (end_time > start_time)
);
COMMENT ON COLUMN instructor_availability.weekday IS 'ISO 1 = Monday .. 7 = Sunday';

CREATE TABLE instructor_leave (
    id             uuid           NOT NULL,
    instructor_id  uuid           NOT NULL,
    school_id      uuid           NOT NULL,
    leave_date     date           NOT NULL,
    status         varchar(20)    NOT NULL DEFAULT 'requested',
    reason         varchar(200)   NULL,
    decided_by     uuid           NULL,
    decided_at     timestamptz(6) NULL,
    created_at     timestamptz(6) NOT NULL,
    updated_at     timestamptz(6) NOT NULL,
    version        bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_instructor_leave PRIMARY KEY (id),
    CONSTRAINT uk_instructor_leave_day UNIQUE (instructor_id, leave_date),
    CONSTRAINT fk_instructor_leave_instructor FOREIGN KEY (instructor_id) REFERENCES instructor (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_instructor_leave_status CHECK (status IN ('requested', 'approved', 'rejected', 'withdrawn'))
);
CREATE INDEX ix_instructor_leave_school ON instructor_leave (school_id, status);

-- ============================================================================================
-- fleet: training vehicles and their legal documents
-- ============================================================================================

CREATE TABLE vehicle (
    id            uuid           NOT NULL,
    school_id     uuid           NOT NULL,
    branch_id     uuid           NOT NULL,
    reg           varchar(20)    NOT NULL,
    model         varchar(80)    NOT NULL,
    cls           varchar(3)     NOT NULL,
    transmission  varchar(6)     NOT NULL,
    status        varchar(20)    NOT NULL DEFAULT 'active',
    created_at    timestamptz(6) NOT NULL,
    updated_at    timestamptz(6) NOT NULL,
    version       bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_vehicle PRIMARY KEY (id),
    CONSTRAINT uk_vehicle_reg UNIQUE (school_id, reg),
    CONSTRAINT fk_vehicle_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_vehicle_branch FOREIGN KEY (branch_id) REFERENCES branch (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_vehicle_cls CHECK (cls IN ('A', 'B', 'B1', 'C')),
    CONSTRAINT ck_vehicle_transmission CHECK (transmission IN ('manual', 'auto')),
    CONSTRAINT ck_vehicle_status CHECK (status IN ('active', 'maintenance', 'retired'))
);
CREATE INDEX ix_vehicle_school_cls ON vehicle (school_id, cls, transmission);
COMMENT ON COLUMN vehicle.reg IS 'registration plate, e.g. WP CAB-4521';

-- API flattens these into revenueExpiry / insuranceExpiry / emissionExpiry.
CREATE TABLE vehicle_document (
    vehicle_id  uuid           NOT NULL,
    doc_type    varchar(20)    NOT NULL,
    expiry      date           NOT NULL,
    file_ref    varchar(200)   NULL,
    updated_at  timestamptz(6) NOT NULL,
    CONSTRAINT pk_vehicle_document PRIMARY KEY (vehicle_id, doc_type),
    CONSTRAINT fk_vehicle_document_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_vehicle_document_type CHECK (doc_type IN ('revenue', 'insurance', 'emission'))
);
CREATE INDEX ix_vehicle_document_expiry ON vehicle_document (expiry);
COMMENT ON COLUMN vehicle_document.file_ref IS 'uploaded scan (later)';

-- ============================================================================================
-- catalogue: training packages, reviews, towns
-- ============================================================================================

CREATE TABLE training_package (
    id              uuid           NOT NULL,
    school_id       uuid           NOT NULL,
    cls             varchar(3)     NOT NULL,
    name            varchar(120)   NOT NULL,
    transmission    varchar(6)     NOT NULL,
    lessons         smallint       NOT NULL,
    theory_hours    smallint       NOT NULL DEFAULT 0,
    duration_weeks  smallint       NOT NULL,
    price           numeric(12,2)  NOT NULL,
    instalments     boolean        NOT NULL DEFAULT FALSE,
    trial_vehicle   boolean        NOT NULL DEFAULT TRUE,
    popular         boolean        NOT NULL DEFAULT FALSE,
    visible         boolean        NOT NULL DEFAULT TRUE,
    sort            smallint       NOT NULL DEFAULT 0,
    created_at      timestamptz(6) NOT NULL,
    updated_at      timestamptz(6) NOT NULL,
    version         bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_training_package PRIMARY KEY (id),
    CONSTRAINT fk_training_package_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_training_package_cls CHECK (cls IN ('A', 'B', 'B1', 'C')),
    CONSTRAINT ck_training_package_transmission CHECK (transmission IN ('manual', 'auto')),
    CONSTRAINT ck_training_package_price CHECK (price >= 0),
    CONSTRAINT ck_training_package_lessons CHECK (lessons > 0)
);
CREATE INDEX ix_training_package_school ON training_package (school_id, visible);
CREATE INDEX ix_training_package_cls_price ON training_package (cls, price);
COMMENT ON COLUMN training_package.visible IS 'Packages page Hide/Show; hidden = no new online enrolments';

-- Towns learners search by. Schools whose home town shares an `area` are shown as "near" each
-- other in search. Replace `area` with geo search when coverage grows.
CREATE TABLE town (
    name        citext      NOT NULL,
    district    varchar(80) NOT NULL,
    area        varchar(40) NOT NULL,
    searchable  boolean     NOT NULL DEFAULT TRUE,
    sort        smallint    NOT NULL DEFAULT 0,
    CONSTRAINT pk_town PRIMARY KEY (name),
    CONSTRAINT ck_town_name_length CHECK (char_length(name) <= 80)
);
CREATE INDEX ix_town_area ON town (area);
COMMENT ON COLUMN town.searchable IS 'offered in the search drop-down';

-- ============================================================================================
-- learners: a student is a platform-level person (one profile across every school they join).
-- Schools reach a student only through an enrolment, and see PII only while consent is granted.
-- ============================================================================================

CREATE TABLE student (
    id             uuid           NOT NULL,
    user_id        uuid           NULL,
    name           varchar(120)   NOT NULL,
    nic_encrypted  bytea          NULL,
    nic_hash       char(64)       NULL,
    nic_masked     varchar(20)    NULL,
    dob            date           NULL,
    phone          varchar(16)    NOT NULL,
    email          varchar(254)   NULL,
    language       varchar(2)     NOT NULL DEFAULT 'si',
    gender         varchar(6)     NULL,
    town           varchar(80)    NOT NULL DEFAULT '',
    anonymised_at  timestamptz(6) NULL,
    created_at     timestamptz(6) NOT NULL,
    updated_at     timestamptz(6) NOT NULL,
    version        bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_student PRIMARY KEY (id),
    CONSTRAINT uk_student_phone UNIQUE (phone),
    CONSTRAINT uk_student_nic UNIQUE (nic_hash),
    CONSTRAINT uk_student_user UNIQUE (user_id),
    CONSTRAINT fk_student_user FOREIGN KEY (user_id) REFERENCES user_account (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_student_nic_encrypted_length CHECK (octet_length(nic_encrypted) <= 128),
    CONSTRAINT ck_student_language CHECK (language IN ('en', 'si', 'ta')),
    CONSTRAINT ck_student_gender CHECK (gender IN ('female', 'male'))
);
COMMENT ON COLUMN student.user_id IS 'NULL for a walk-in who has not claimed the account yet';
COMMENT ON COLUMN student.nic_encrypted IS 'AES-GCM ciphertext; key outside the DB';
COMMENT ON COLUMN student.nic_hash IS 'HMAC-SHA256 of the normalised NIC, for duplicate checks';
COMMENT ON COLUMN student.nic_masked IS 'display form, e.g. 2004123••••5';
COMMENT ON COLUMN student.phone IS 'E.164';

-- Required for students under 18; gets read-only access once user_id is set.
CREATE TABLE guardian (
    student_id  uuid           NOT NULL,
    name        varchar(120)   NOT NULL,
    phone       varchar(16)    NOT NULL,
    relation    varchar(30)    NOT NULL,
    user_id     uuid           NULL,
    created_at  timestamptz(6) NOT NULL,
    updated_at  timestamptz(6) NOT NULL,
    version     bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_guardian PRIMARY KEY (student_id),
    CONSTRAINT fk_guardian_student FOREIGN KEY (student_id) REFERENCES student (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT fk_guardian_user FOREIGN KEY (user_id) REFERENCES user_account (id) DEFERRABLE INITIALLY DEFERRED -- cross-module
);

-- Profile page "Shared with schools" toggles. Current state = latest row per (student, school).
CREATE TABLE consent (
    id            uuid           NOT NULL,
    student_id    uuid           NOT NULL,
    school_id     uuid           NOT NULL,
    granted_at    timestamptz(6) NOT NULL,
    withdrawn_at  timestamptz(6) NULL,
    CONSTRAINT pk_consent PRIMARY KEY (id),
    CONSTRAINT fk_consent_student FOREIGN KEY (student_id) REFERENCES student (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT fk_consent_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED -- cross-module
);
CREATE INDEX ix_consent_lookup ON consent (student_id, school_id, granted_at);
CREATE INDEX ix_consent_school ON consent (school_id);

-- PDPA requests: "Download my data" and "Delete my account". A deletion waits out a grace period
-- (due_at), then the student's personal details are erased (student.anonymised_at).
CREATE TABLE data_request (
    id            uuid           NOT NULL,
    student_id    uuid           NOT NULL,
    request_type  varchar(10)    NOT NULL,
    status        varchar(20)    NOT NULL DEFAULT 'received',
    result_ref    varchar(200)   NULL,
    requested_at  timestamptz(6) NOT NULL,
    due_at        timestamptz(6) NULL,
    completed_at  timestamptz(6) NULL,
    CONSTRAINT pk_data_request PRIMARY KEY (id),
    CONSTRAINT fk_data_request_student FOREIGN KEY (student_id) REFERENCES student (id) DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_data_request_type CHECK (request_type IN ('export', 'delete')),
    CONSTRAINT ck_data_request_status CHECK (status IN ('received', 'processing', 'completed', 'rejected'))
);
CREATE INDEX ix_data_request_student ON data_request (student_id);
COMMENT ON COLUMN data_request.due_at IS 'deletion: when the job may erase the account';

-- ============================================================================================
-- identity: what a signed-in user may act as. Becomes the role claims in the access token.
-- school_id is NULL for STUDENT, GUARDIAN and PLATFORM_ADMIN.
-- ============================================================================================

CREATE TABLE membership (
    id             uuid           NOT NULL,
    user_id        uuid           NOT NULL,
    role           varchar(20)    NOT NULL,
    school_id      uuid           NULL,
    student_id     uuid           NULL,
    instructor_id  uuid           NULL,
    created_at     timestamptz(6) NOT NULL,
    CONSTRAINT pk_membership PRIMARY KEY (id),
    CONSTRAINT uk_membership UNIQUE NULLS NOT DISTINCT (user_id, role, school_id),
    CONSTRAINT fk_membership_user FOREIGN KEY (user_id) REFERENCES user_account (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT fk_membership_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_membership_student FOREIGN KEY (student_id) REFERENCES student (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_membership_instructor FOREIGN KEY (instructor_id) REFERENCES instructor (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_membership_role CHECK (role IN (
        'STUDENT', 'GUARDIAN', 'SCHOOL_OWNER', 'FRONT_DESK', 'ACCOUNTANT', 'INSTRUCTOR', 'PLATFORM_ADMIN')),
    CONSTRAINT ck_membership_scope CHECK (
        (role IN ('SCHOOL_OWNER', 'FRONT_DESK', 'ACCOUNTANT', 'INSTRUCTOR') AND school_id IS NOT NULL)
        OR (role IN ('STUDENT', 'GUARDIAN', 'PLATFORM_ADMIN') AND school_id IS NULL)),
    CONSTRAINT ck_membership_links CHECK (
        (role <> 'INSTRUCTOR' OR instructor_id IS NOT NULL)
        AND (role NOT IN ('STUDENT', 'GUARDIAN') OR student_id IS NOT NULL))
);
CREATE INDEX ix_membership_school ON membership (school_id, role);
CREATE INDEX ix_membership_user ON membership (user_id, created_at);

-- ============================================================================================
-- enrolment: a student's course at one school, and their licence journey
-- medical -> written -> permit -> training -> trial -> licensed.
-- ============================================================================================

CREATE TABLE enrolment (
    id                     uuid           NOT NULL,
    student_id             uuid           NOT NULL,
    school_id              uuid           NOT NULL,
    package_id             uuid           NOT NULL,
    instructor_id          uuid           NOT NULL,
    branch_id              uuid           NOT NULL,
    instructor_preference  varchar(6)     NOT NULL DEFAULT 'any',
    status                 varchar(20)    NOT NULL DEFAULT 'active',
    stage                  varchar(20)    NOT NULL DEFAULT 'medical',
    channel                varchar(10)    NOT NULL,
    medical_date           date           NOT NULL,
    written_date           date           NULL,
    written_result         varchar(4)     NULL,
    written_attempts       smallint       NOT NULL DEFAULT 0,
    permit_date            date           NULL,
    trial_date             date           NULL,
    trial_attempts         smallint       NOT NULL DEFAULT 0,
    licensed_date          date           NULL,
    total                  numeric(12,2)  NOT NULL,
    paid                   numeric(12,2)  NOT NULL DEFAULT 0,
    lessons_total          smallint       NOT NULL,
    notes                  text           NULL,
    created_at             timestamptz(6) NOT NULL,
    updated_at             timestamptz(6) NOT NULL,
    version                bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_enrolment PRIMARY KEY (id),
    CONSTRAINT fk_enrolment_student FOREIGN KEY (student_id) REFERENCES student (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_enrolment_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_enrolment_package FOREIGN KEY (package_id) REFERENCES training_package (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_enrolment_instructor FOREIGN KEY (instructor_id) REFERENCES instructor (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_enrolment_branch FOREIGN KEY (branch_id) REFERENCES branch (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_enrolment_instructor_preference CHECK (instructor_preference IN ('female', 'any')),
    CONSTRAINT ck_enrolment_status CHECK (status IN ('pending', 'active', 'completed', 'cancelled')),
    CONSTRAINT ck_enrolment_stage CHECK (stage IN ('medical', 'written', 'permit', 'training', 'trial', 'licensed')),
    CONSTRAINT ck_enrolment_channel CHECK (channel IN ('online', 'desk')),
    CONSTRAINT ck_enrolment_written_result CHECK (written_result IS NULL OR written_result IN ('pass', 'fail')),
    CONSTRAINT ck_enrolment_money CHECK (total >= 0 AND paid >= 0 AND paid <= total)
);
CREATE INDEX ix_enrolment_school_stage ON enrolment (school_id, stage);
CREATE INDEX ix_enrolment_school_created ON enrolment (school_id, created_at);
CREATE INDEX ix_enrolment_student ON enrolment (student_id);
CREATE INDEX ix_enrolment_instructor ON enrolment (instructor_id, status);
COMMENT ON COLUMN enrolment.channel IS 'online = marketplace, desk = walk-in';
COMMENT ON COLUMN enrolment.total IS 'package price at enrolment time';
COMMENT ON COLUMN enrolment.paid IS 'maintained with payments in one transaction';
COMMENT ON INDEX ix_enrolment_school_created IS 'monthly novice intake count';

-- Current score per skill (0-5). Keys match the frontend SkillKey union.
CREATE TABLE enrolment_skill (
    enrolment_id  uuid        NOT NULL,
    skill_key     varchar(20) NOT NULL,
    score         smallint    NOT NULL DEFAULT 0,
    CONSTRAINT pk_enrolment_skill PRIMARY KEY (enrolment_id, skill_key),
    CONSTRAINT fk_enrolment_skill FOREIGN KEY (enrolment_id) REFERENCES enrolment (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_enrolment_skill_key CHECK (skill_key IN (
        'mirrors', 'movingOff', 'steering', 'reverseParking', 'lManoeuvre', 'roadRules', 'speed', 'junctions')),
    CONSTRAINT ck_enrolment_skill_score CHECK (score BETWEEN 0 AND 5)
);

-- Audit of every stage change (student file "Record medical done" ... "Record trial pass").
CREATE TABLE stage_transition (
    id               uuid           NOT NULL,
    enrolment_id     uuid           NOT NULL,
    from_stage       varchar(20)    NOT NULL,
    to_stage         varchar(20)    NOT NULL,
    payload          jsonb          NULL,
    by_user_id       uuid           NULL,
    transitioned_at  timestamptz(6) NOT NULL,
    CONSTRAINT pk_stage_transition PRIMARY KEY (id),
    CONSTRAINT fk_stage_transition_enrolment FOREIGN KEY (enrolment_id) REFERENCES enrolment (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX ix_stage_transition_enrolment ON stage_transition (enrolment_id, transitioned_at);
COMMENT ON COLUMN stage_transition.payload IS 'dates / results recorded with the change';

-- Reviews. "Reviews from enrolled students only": one per enrolment, enforced by FK + unique.
-- Reviews carried over from before a school joined DriveHub have no enrolment here.
CREATE TABLE review (
    id            uuid           NOT NULL,
    school_id     uuid           NOT NULL,
    enrolment_id  uuid           NULL,
    source        varchar(10)    NOT NULL DEFAULT 'platform',
    author        varchar(60)    NOT NULL,
    town          varchar(80)    NOT NULL DEFAULT '',
    rating        smallint       NOT NULL,
    body          text           NOT NULL,
    cls           varchar(3)     NOT NULL,
    status        varchar(20)    NOT NULL DEFAULT 'published',
    created_at    timestamptz(6) NOT NULL,
    updated_at    timestamptz(6) NOT NULL,
    version       bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_review PRIMARY KEY (id),
    CONSTRAINT uk_review_enrolment UNIQUE (enrolment_id),
    CONSTRAINT fk_review_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_review_enrolment FOREIGN KEY (enrolment_id) REFERENCES enrolment (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_review_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT ck_review_cls CHECK (cls IN ('A', 'B', 'B1', 'C')),
    CONSTRAINT ck_review_status CHECK (status IN ('published', 'hidden')),
    CONSTRAINT ck_review_source CHECK (source IN ('platform', 'imported')),
    CONSTRAINT ck_review_source_enrolment CHECK (source <> 'platform' OR enrolment_id IS NOT NULL)
);
CREATE INDEX ix_review_school ON review (school_id, status, created_at);
COMMENT ON COLUMN review.author IS 'display form, e.g. Dilini F.';
COMMENT ON COLUMN review.body IS 'API field: text';

-- ============================================================================================
-- scheduling: one calendar for lessons, theory classes, exams, medicals and simulator sessions.
-- Deadlines (medical / permit expiry, earliest trial) are computed, never stored.
-- Double booking is prevented in the booking transaction: lock instructor, vehicle and student
-- rows (in that order) with SELECT ... FOR UPDATE, check overlaps, then insert.
-- ============================================================================================

CREATE TABLE calendar_event (
    id             uuid           NOT NULL,
    school_id      uuid           NOT NULL,
    type           varchar(12)    NOT NULL,
    title          varchar(160)   NOT NULL,
    start_at       timestamptz(6) NOT NULL,
    end_at         timestamptz(6) NOT NULL,
    status         varchar(12)    NOT NULL DEFAULT 'scheduled',
    student_id     uuid           NULL,
    enrolment_id   uuid           NULL,
    instructor_id  uuid           NULL,
    vehicle_id     uuid           NULL,
    branch_id      uuid           NULL,
    pickup         varchar(160)   NULL,
    capacity       smallint       NULL,
    note           varchar(500)   NULL,
    booked_by      uuid           NULL,
    cancelled_at   timestamptz(6) NULL,
    created_at     timestamptz(6) NOT NULL,
    updated_at     timestamptz(6) NOT NULL,
    version        bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_calendar_event PRIMARY KEY (id),
    CONSTRAINT fk_calendar_event_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_calendar_event_student FOREIGN KEY (student_id) REFERENCES student (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_calendar_event_enrolment FOREIGN KEY (enrolment_id) REFERENCES enrolment (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_calendar_event_instructor FOREIGN KEY (instructor_id) REFERENCES instructor (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_calendar_event_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_calendar_event_branch FOREIGN KEY (branch_id) REFERENCES branch (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_calendar_event_type CHECK (type IN ('lesson', 'theory', 'written', 'trial', 'medical', 'simulator')),
    CONSTRAINT ck_calendar_event_status CHECK (status IN ('scheduled', 'completed', 'no_show', 'cancelled')),
    CONSTRAINT ck_calendar_event_time CHECK (end_at > start_at),
    CONSTRAINT ck_calendar_event_lesson CHECK (type <> 'lesson' OR (enrolment_id IS NOT NULL AND instructor_id IS NOT NULL))
);
CREATE INDEX ix_calendar_event_school ON calendar_event (school_id, start_at);
CREATE INDEX ix_calendar_event_instructor ON calendar_event (instructor_id, start_at);
CREATE INDEX ix_calendar_event_vehicle ON calendar_event (vehicle_id, start_at);
CREATE INDEX ix_calendar_event_student ON calendar_event (student_id, start_at);
CREATE INDEX ix_calendar_event_enrolment ON calendar_event (enrolment_id, type, status);
COMMENT ON COLUMN calendar_event.capacity IS 'theory classes';

CREATE TABLE event_attendee (
    event_id    uuid NOT NULL,
    student_id  uuid NOT NULL,
    CONSTRAINT pk_event_attendee PRIMARY KEY (event_id, student_id),
    CONSTRAINT fk_event_attendee_event FOREIGN KEY (event_id) REFERENCES calendar_event (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT fk_event_attendee_student FOREIGN KEY (student_id) REFERENCES student (id) DEFERRABLE INITIALLY DEFERRED -- cross-module
);
CREATE INDEX ix_event_attendee_student ON event_attendee (student_id);

CREATE TABLE event_focus (
    event_id   uuid        NOT NULL,
    skill_key  varchar(20) NOT NULL,
    sort       integer     NOT NULL DEFAULT 0,
    CONSTRAINT pk_event_focus PRIMARY KEY (event_id, skill_key),
    CONSTRAINT fk_event_focus_event FOREIGN KEY (event_id) REFERENCES calendar_event (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_event_focus_key CHECK (skill_key IN (
        'mirrors', 'movingOff', 'steering', 'reverseParking', 'lManoeuvre', 'roadRules', 'speed', 'junctions'))
);

-- What the instructor recorded at the end of a lesson (history; enrolment_skill holds the current value).
CREATE TABLE lesson_skill_rating (
    event_id   uuid        NOT NULL,
    skill_key  varchar(20) NOT NULL,
    score      smallint    NOT NULL,
    CONSTRAINT pk_lesson_skill_rating PRIMARY KEY (event_id, skill_key),
    CONSTRAINT fk_lesson_skill_rating_event FOREIGN KEY (event_id) REFERENCES calendar_event (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_lesson_skill_rating_key CHECK (skill_key IN (
        'mirrors', 'movingOff', 'steering', 'reverseParking', 'lManoeuvre', 'roadRules', 'speed', 'junctions')),
    CONSTRAINT ck_lesson_skill_rating_score CHECK (score BETWEEN 0 AND 5)
);

CREATE TABLE lesson_note (
    event_id    uuid           NOT NULL,
    note        varchar(1000)  NOT NULL,
    created_at  timestamptz(6) NOT NULL,
    CONSTRAINT pk_lesson_note PRIMARY KEY (event_id),
    CONSTRAINT fk_lesson_note_event FOREIGN KEY (event_id) REFERENCES calendar_event (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);
COMMENT ON COLUMN lesson_note.note IS 'instructor note shown to the student';

-- ============================================================================================
-- billing: what is owed (instalment), what was received (payment) and how one pays the other
-- (payment_allocation). The UI's single Payment list is a read view over payment + open instalments.
-- "overdue" is derived (status = 'due' AND due_date < today in Asia/Colombo), not stored.
-- ============================================================================================

CREATE TABLE instalment (
    id            uuid           NOT NULL,
    enrolment_id  uuid           NOT NULL,
    school_id     uuid           NOT NULL,
    student_id    uuid           NOT NULL,
    label         varchar(60)    NOT NULL,
    amount        numeric(12,2)  NOT NULL,
    due_date      date           NOT NULL,
    status        varchar(12)    NOT NULL DEFAULT 'due',
    created_at    timestamptz(6) NOT NULL,
    updated_at    timestamptz(6) NOT NULL,
    version       bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_instalment PRIMARY KEY (id),
    CONSTRAINT fk_instalment_enrolment FOREIGN KEY (enrolment_id) REFERENCES enrolment (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_instalment_status CHECK (status IN ('due', 'paid', 'cancelled')),
    CONSTRAINT ck_instalment_amount CHECK (amount > 0)
);
CREATE INDEX ix_instalment_enrolment ON instalment (enrolment_id, status, due_date);
CREATE INDEX ix_instalment_school_due ON instalment (school_id, status, due_date);
COMMENT ON COLUMN instalment.label IS 'Deposit, Balance, Instalment 2 ...';

CREATE TABLE payment (
    id            uuid           NOT NULL,
    enrolment_id  uuid           NOT NULL,
    school_id     uuid           NOT NULL,
    student_id    uuid           NOT NULL,
    amount        numeric(12,2)  NOT NULL,
    method        varchar(10)    NOT NULL,
    status        varchar(10)    NOT NULL DEFAULT 'pending',
    ref           varchar(40)    NOT NULL,
    gateway_ref   varchar(80)    NULL,
    label         varchar(60)    NOT NULL DEFAULT 'Payment',
    recorded_by   uuid           NULL,
    paid_at       timestamptz(6) NULL,
    created_at    timestamptz(6) NOT NULL,
    updated_at    timestamptz(6) NOT NULL,
    version       bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_payment PRIMARY KEY (id),
    CONSTRAINT uk_payment_ref UNIQUE (school_id, ref),
    CONSTRAINT uk_payment_gateway_ref UNIQUE (gateway_ref),
    CONSTRAINT fk_payment_enrolment FOREIGN KEY (enrolment_id) REFERENCES enrolment (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_payment_method CHECK (method IN ('card', 'lankaqr', 'ezcash', 'cash', 'bank')),
    CONSTRAINT ck_payment_status CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
    CONSTRAINT ck_payment_amount CHECK (amount > 0)
);
CREATE INDEX ix_payment_enrolment ON payment (enrolment_id);
CREATE INDEX ix_payment_school_paid ON payment (school_id, status, paid_at);
COMMENT ON COLUMN payment.ref IS 'receipt number shown to users, e.g. PH-482137';
COMMENT ON COLUMN payment.gateway_ref IS 'PayHere payment_id';
COMMENT ON COLUMN payment.recorded_by IS 'staff user for desk payments';

CREATE TABLE payment_allocation (
    payment_id     uuid          NOT NULL,
    instalment_id  uuid          NOT NULL,
    amount         numeric(12,2) NOT NULL,
    CONSTRAINT pk_payment_allocation PRIMARY KEY (payment_id, instalment_id),
    CONSTRAINT fk_payment_allocation_payment FOREIGN KEY (payment_id) REFERENCES payment (id) DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT fk_payment_allocation_instalment FOREIGN KEY (instalment_id) REFERENCES instalment (id) DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT ck_payment_allocation_amount CHECK (amount > 0)
);
CREATE INDEX ix_payment_allocation_instalment ON payment_allocation (instalment_id);

-- Raw PayHere notify_url calls, kept for reconciliation and disputes.
CREATE TABLE gateway_notification (
    id            uuid           NOT NULL,
    provider      varchar(20)    NOT NULL DEFAULT 'payhere',
    order_id      varchar(80)    NULL,
    payload       jsonb          NOT NULL,
    signature_ok  boolean        NOT NULL,
    processed_at  timestamptz(6) NULL,
    received_at   timestamptz(6) NOT NULL,
    CONSTRAINT pk_gateway_notification PRIMARY KEY (id)
);
CREATE INDEX ix_gateway_notification_order ON gateway_notification (order_id);

-- ============================================================================================
-- notifications: queued SMS / push (sent by a worker), in-app notices and per-user preferences.
-- Kinds: transactional (codes, receipts, booking changes: always sent, never counted against a
-- quota), reminder (automatic reminders: respect the SMS preference and the school's monthly SMS
-- allowance), school (sent by school staff: counted against the allowance), staff (alerts to
-- school staff: counted, never blocked).
-- ============================================================================================

CREATE TABLE notification_outbox (
    id             uuid           NOT NULL,
    user_id        uuid           NULL,
    phone          varchar(16)    NULL,
    channel        varchar(10)    NOT NULL,
    kind           varchar(14)    NOT NULL DEFAULT 'transactional',
    template_key   varchar(60)    NOT NULL,
    locale         varchar(2)     NOT NULL,
    params         jsonb          NOT NULL,
    status         varchar(10)    NOT NULL DEFAULT 'queued',
    attempts       smallint       NOT NULL DEFAULT 0,
    last_error     varchar(500)   NULL,
    send_after     timestamptz(6) NOT NULL,
    sent_at        timestamptz(6) NULL,
    dedupe_key     varchar(120)   NULL,
    school_id      uuid           NULL,
    created_at     timestamptz(6) NOT NULL,
    CONSTRAINT pk_notification_outbox PRIMARY KEY (id),
    CONSTRAINT uk_notification_outbox_dedupe UNIQUE (dedupe_key),
    CONSTRAINT ck_notification_outbox_channel CHECK (channel IN ('sms', 'whatsapp', 'push')),
    CONSTRAINT ck_notification_outbox_kind CHECK (kind IN ('transactional', 'reminder', 'school', 'staff')),
    CONSTRAINT ck_notification_outbox_status CHECK (status IN ('queued', 'sent', 'failed', 'skipped')),
    CONSTRAINT ck_notification_outbox_locale CHECK (locale IN ('en', 'si', 'ta'))
);
CREATE INDEX ix_notification_outbox_due ON notification_outbox (status, send_after);
CREATE INDEX ix_notification_outbox_school ON notification_outbox (school_id, created_at);
COMMENT ON COLUMN notification_outbox.template_key IS 'e.g. lesson.booked, payment.receipt';
COMMENT ON COLUMN notification_outbox.dedupe_key IS 'stops the same reminder going twice';
COMMENT ON COLUMN notification_outbox.school_id IS 'for per-plan SMS quotas';

CREATE TABLE notice (
    id          uuid           NOT NULL,
    audience    varchar(10)    NOT NULL,
    owner_id    uuid           NOT NULL,
    tone        varchar(10)    NOT NULL DEFAULT 'info',
    title       varchar(160)   NOT NULL,
    body        varchar(1000)  NOT NULL,
    read_at     timestamptz(6) NULL,
    created_at  timestamptz(6) NOT NULL,
    CONSTRAINT pk_notice PRIMARY KEY (id),
    CONSTRAINT ck_notice_audience CHECK (audience IN ('student', 'school')),
    CONSTRAINT ck_notice_tone CHECK (tone IN ('info', 'warning', 'success', 'error'))
);
CREATE INDEX ix_notice_owner ON notice (audience, owner_id, created_at);
COMMENT ON COLUMN notice.owner_id IS 'student id or school id, by audience';

CREATE TABLE notification_pref (
    user_id     uuid           NOT NULL,
    channel     varchar(10)    NOT NULL,
    enabled     boolean        NOT NULL,
    updated_at  timestamptz(6) NOT NULL,
    CONSTRAINT pk_notification_pref PRIMARY KEY (user_id, channel),
    CONSTRAINT fk_notification_pref_user FOREIGN KEY (user_id) REFERENCES user_account (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_notification_pref_channel CHECK (channel IN ('sms', 'whatsapp', 'push'))
);

-- ============================================================================================
-- shared: request idempotency, who changed what, and the Spring Modulith event publication
-- registry. The registry tables are kept (empty) so data copied from the MySQL database has a
-- home; the NestJS backend delivers module events in-process and does not use them.
-- ============================================================================================

CREATE TABLE idempotency_key (
    idem_key         varchar(80)    NOT NULL,
    user_id          uuid           NOT NULL,
    request_hash     char(64)       NOT NULL,
    response_status  smallint       NULL,
    response_body    text           NULL,
    created_at       timestamptz(6) NOT NULL,
    expires_at       timestamptz(6) NOT NULL,
    CONSTRAINT pk_idempotency_key PRIMARY KEY (user_id, idem_key)
);
CREATE INDEX ix_idempotency_key_expiry ON idempotency_key (expires_at);

CREATE TABLE event_publication (
    id                      uuid           NOT NULL,
    listener_id             varchar(512)   NOT NULL,
    event_type              varchar(512)   NOT NULL,
    serialized_event        varchar(4000)  NOT NULL,
    publication_date        timestamptz(6) NOT NULL,
    completion_date         timestamptz(6) NULL,
    status                  varchar(20)    NULL,
    completion_attempts     integer        NOT NULL DEFAULT 0,
    last_resubmission_date  timestamptz(6) NULL,
    CONSTRAINT pk_event_publication PRIMARY KEY (id)
);
CREATE INDEX ix_event_publication_completion ON event_publication (completion_date);

CREATE TABLE event_publication_archive (
    id                      uuid           NOT NULL,
    listener_id             varchar(512)   NOT NULL,
    event_type              varchar(512)   NOT NULL,
    serialized_event        varchar(4000)  NOT NULL,
    publication_date        timestamptz(6) NOT NULL,
    completion_date         timestamptz(6) NULL,
    status                  varchar(20)    NULL,
    completion_attempts     integer        NOT NULL DEFAULT 0,
    last_resubmission_date  timestamptz(6) NULL,
    CONSTRAINT pk_event_publication_archive PRIMARY KEY (id)
);
CREATE INDEX ix_event_publication_archive_completion ON event_publication_archive (completion_date);

-- Written in the same transaction as the change, so a rolled-back change leaves no audit row.
-- Rows are never updated or deleted.
CREATE TABLE audit_log (
    id           uuid           NOT NULL,
    at           timestamptz(6) NOT NULL,
    actor_id     uuid           NULL,
    actor_name   varchar(120)   NULL,
    school_id    uuid           NULL,
    action       varchar(60)    NOT NULL,
    target_type  varchar(30)    NOT NULL,
    target_id    varchar(64)    NULL,
    details      jsonb          NULL,
    request_id   varchar(64)    NULL,
    CONSTRAINT pk_audit_log PRIMARY KEY (id)
);
CREATE INDEX ix_audit_log_at ON audit_log (at);
CREATE INDEX ix_audit_log_school ON audit_log (school_id, at);
CREATE INDEX ix_audit_log_target ON audit_log (target_type, target_id);
COMMENT ON COLUMN audit_log.actor_id IS 'user_account id; NULL for system jobs';
COMMENT ON COLUMN audit_log.action IS 'e.g. school.status, plan.update, consent.withdraw';
