-- Expenses: what the school spends (rent, utilities, stationery, fuel and maintenance per vehicle,
-- insurance, salaries, other), the pay terms of the people it pays, and the monthly salary runs.

-- Who the school pays and how. Instructors are linked so their lessons can be counted from the
-- calendar; office and other staff (cleaner, security) are a name and a role.
--   basic_lessons: basic salary plus a rate for every lesson taught (completed or no-show)
--   lessons:       per lesson only (freelance instructor, no basic, no EPF/ETF)
--   monthly:       fixed monthly salary
CREATE TABLE payee (
    id             uuid           NOT NULL,
    school_id      uuid           NOT NULL,
    instructor_id  uuid           NULL,
    name           varchar(80)    NOT NULL,
    role           varchar(40)    NOT NULL,
    pay_type       varchar(16)    NOT NULL,
    basic          numeric(12, 2) NOT NULL DEFAULT 0,
    lesson_rate    numeric(12, 2) NOT NULL DEFAULT 0,
    epf            boolean        NOT NULL DEFAULT true,
    active         boolean        NOT NULL DEFAULT true,
    created_at     timestamptz(6) NOT NULL,
    updated_at     timestamptz(6) NOT NULL,
    version        bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_payee PRIMARY KEY (id),
    CONSTRAINT uk_payee_instructor UNIQUE (school_id, instructor_id),
    CONSTRAINT fk_payee_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_payee_instructor FOREIGN KEY (instructor_id) REFERENCES instructor (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_payee_pay_type CHECK (pay_type IN ('basic_lessons', 'lessons', 'monthly')),
    CONSTRAINT ck_payee_amounts CHECK (basic >= 0 AND lesson_rate >= 0),
    -- Pay by the lesson needs the instructor whose lessons are counted.
    CONSTRAINT ck_payee_lessons_instructor CHECK (pay_type = 'monthly' OR instructor_id IS NOT NULL),
    CONSTRAINT ck_payee_freelance CHECK (pay_type <> 'lessons' OR (basic = 0 AND NOT epf))
);
CREATE INDEX ix_payee_school ON payee (school_id);

-- One month's salaries, recorded as paid. The lines keep what was paid (lessons, gross, EPF, net) even
-- if pay terms change later. Undoing a run deletes it and its salary expenses.
CREATE TABLE salary_run (
    id            uuid           NOT NULL,
    school_id     uuid           NOT NULL,
    month         date           NOT NULL,
    paid_on       date           NOT NULL,
    method        varchar(10)    NOT NULL,
    gross         numeric(12, 2) NOT NULL,
    employee_epf  numeric(12, 2) NOT NULL,
    employer_epf  numeric(12, 2) NOT NULL,
    etf           numeric(12, 2) NOT NULL,
    net           numeric(12, 2) NOT NULL,
    lines         jsonb          NOT NULL,
    created_by    uuid           NULL,
    created_at    timestamptz(6) NOT NULL,
    CONSTRAINT pk_salary_run PRIMARY KEY (id),
    CONSTRAINT uk_salary_run_month UNIQUE (school_id, month),
    CONSTRAINT fk_salary_run_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_salary_run_month CHECK (EXTRACT(DAY FROM month) = 1),
    CONSTRAINT ck_salary_run_method CHECK (method IN ('cash', 'bank', 'card', 'cheque'))
);

CREATE TABLE expense (
    id             uuid           NOT NULL,
    school_id      uuid           NOT NULL,
    category       varchar(16)    NOT NULL,
    amount         numeric(12, 2) NOT NULL,
    spent_on       date           NOT NULL,
    method         varchar(10)    NOT NULL,
    vehicle_id     uuid           NULL,
    reason         varchar(200)   NULL,
    litres         numeric(7, 2)  NULL,
    odometer       integer        NULL,
    vendor         varchar(80)    NULL,
    reference      varchar(60)    NULL,
    note           varchar(300)   NULL,
    salary_run_id  uuid           NULL,
    payee_id       uuid           NULL,
    created_by     uuid           NULL,
    created_at     timestamptz(6) NOT NULL,
    updated_at     timestamptz(6) NOT NULL,
    version        bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_expense PRIMARY KEY (id),
    CONSTRAINT fk_expense_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_expense_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_expense_salary_run FOREIGN KEY (salary_run_id) REFERENCES salary_run (id) ON DELETE CASCADE,
    CONSTRAINT fk_expense_payee FOREIGN KEY (payee_id) REFERENCES payee (id) ON DELETE SET NULL,
    CONSTRAINT ck_expense_category CHECK (category IN ('rent', 'utilities', 'stationery', 'fuel', 'maintenance', 'insurance', 'salary', 'other')),
    CONSTRAINT ck_expense_method CHECK (method IN ('cash', 'bank', 'card', 'cheque')),
    CONSTRAINT ck_expense_amount CHECK (amount > 0),
    -- Fuel and maintenance belong to a vehicle; nothing else does.
    CONSTRAINT ck_expense_vehicle CHECK ((category IN ('fuel', 'maintenance')) = (vehicle_id IS NOT NULL)),
    -- Maintenance history: every repair or service says why.
    CONSTRAINT ck_expense_reason CHECK (category <> 'maintenance' OR (reason IS NOT NULL AND length(btrim(reason)) > 0)),
    CONSTRAINT ck_expense_fuel CHECK (category = 'fuel' OR (litres IS NULL AND odometer IS NULL)),
    CONSTRAINT ck_expense_litres CHECK (litres IS NULL OR litres > 0),
    CONSTRAINT ck_expense_odometer CHECK (odometer IS NULL OR odometer >= 0)
);
CREATE INDEX ix_expense_school ON expense (school_id, spent_on);
CREATE INDEX ix_expense_vehicle ON expense (vehicle_id, spent_on);

-- Why a vehicle is off the road, from when (Vehicles page "Maintenance").
ALTER TABLE vehicle ADD COLUMN maintenance_reason varchar(200) NULL;
ALTER TABLE vehicle ADD COLUMN maintenance_since date NULL;
