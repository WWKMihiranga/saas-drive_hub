-- Cash book: the school's main cash book and its bank accounts, and the money moved between them.
-- Each account's ledger is built from student payments (into the main cash book), expenses (out of the
-- account they were paid from) and these transfers.

CREATE TABLE money_account (
    id               uuid           NOT NULL,
    school_id        uuid           NOT NULL,
    kind             varchar(4)     NOT NULL,
    bank             varchar(60)    NULL,
    branch           varchar(60)    NULL,
    account_no       varchar(30)    NULL,
    opening_balance  numeric(12, 2) NOT NULL DEFAULT 0,
    opening_date     date           NULL,
    active           boolean        NOT NULL DEFAULT true,
    created_at       timestamptz(6) NOT NULL,
    updated_at       timestamptz(6) NOT NULL,
    version          bigint         NOT NULL DEFAULT 0,
    CONSTRAINT pk_money_account PRIMARY KEY (id),
    CONSTRAINT fk_money_account_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT ck_money_account_kind CHECK (kind IN ('cash', 'bank')),
    -- A bank account says which bank and which account.
    CONSTRAINT ck_money_account_bank CHECK (kind = 'cash' OR (bank IS NOT NULL AND account_no IS NOT NULL))
);
-- One main cash book per school.
CREATE UNIQUE INDEX uk_money_account_cash ON money_account (school_id) WHERE kind = 'cash';
CREATE INDEX ix_money_account_school ON money_account (school_id);

-- Record transaction: deposit (cash book or a bank -> a bank), withdrawal (a bank -> cash book or a
-- bank), other (money from outside into an account). A note is always required.
CREATE TABLE money_transfer (
    id               uuid           NOT NULL,
    school_id        uuid           NOT NULL,
    kind             varchar(10)    NOT NULL,
    from_account_id  uuid           NULL,
    to_account_id    uuid           NOT NULL,
    amount           numeric(12, 2) NOT NULL,
    on_date          date           NOT NULL,
    note             varchar(300)   NOT NULL,
    interbank        boolean        NOT NULL DEFAULT false,
    created_by       uuid           NULL,
    created_at       timestamptz(6) NOT NULL,
    CONSTRAINT pk_money_transfer PRIMARY KEY (id),
    CONSTRAINT fk_money_transfer_school FOREIGN KEY (school_id) REFERENCES school (id) DEFERRABLE INITIALLY DEFERRED, -- cross-module
    CONSTRAINT fk_money_transfer_from FOREIGN KEY (from_account_id) REFERENCES money_account (id),
    CONSTRAINT fk_money_transfer_to FOREIGN KEY (to_account_id) REFERENCES money_account (id),
    CONSTRAINT ck_money_transfer_kind CHECK (kind IN ('deposit', 'withdrawal', 'other')),
    CONSTRAINT ck_money_transfer_amount CHECK (amount > 0),
    CONSTRAINT ck_money_transfer_note CHECK (length(btrim(note)) > 0),
    -- "Other" is money from outside; deposits and withdrawals move money between two accounts.
    CONSTRAINT ck_money_transfer_from CHECK ((kind = 'other') = (from_account_id IS NULL)),
    CONSTRAINT ck_money_transfer_accounts CHECK (from_account_id IS NULL OR from_account_id <> to_account_id)
);
CREATE INDEX ix_money_transfer_school ON money_transfer (school_id, on_date);

-- Expenses say which account paid them (NULL: the main cash book). The Rs 25 inter-bank fee is its own
-- expense ("bank_charges"), linked to the transfer or expense that caused it and removed with it.
ALTER TABLE expense ADD COLUMN account_id uuid NULL;
ALTER TABLE expense ADD COLUMN transfer_id uuid NULL;
ALTER TABLE expense ADD COLUMN parent_expense_id uuid NULL;
ALTER TABLE expense ADD COLUMN interbank boolean NOT NULL DEFAULT false;
ALTER TABLE expense ADD CONSTRAINT fk_expense_account FOREIGN KEY (account_id) REFERENCES money_account (id);
ALTER TABLE expense ADD CONSTRAINT fk_expense_transfer FOREIGN KEY (transfer_id) REFERENCES money_transfer (id) ON DELETE CASCADE;
ALTER TABLE expense ADD CONSTRAINT fk_expense_parent FOREIGN KEY (parent_expense_id) REFERENCES expense (id) ON DELETE CASCADE;
ALTER TABLE expense DROP CONSTRAINT ck_expense_category;
ALTER TABLE expense ADD CONSTRAINT ck_expense_category CHECK (category IN ('rent', 'utilities', 'stationery', 'fuel', 'maintenance', 'insurance', 'salary', 'bank_charges', 'other'));
CREATE INDEX ix_expense_account ON expense (account_id, spent_on);

ALTER TABLE salary_run ADD COLUMN account_id uuid NULL;
ALTER TABLE salary_run ADD CONSTRAINT fk_salary_run_account FOREIGN KEY (account_id) REFERENCES money_account (id);
