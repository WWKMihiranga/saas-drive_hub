-- Stage-wise registration: a learner who already took the medical, passed the written test (has a
-- learner's permit), or only needs the trial joins the school at that stage. Existing enrolments all
-- started at the medical, which is the default.
ALTER TABLE enrolment
    ADD COLUMN start_stage varchar(20) NOT NULL DEFAULT 'medical',
    ADD CONSTRAINT ck_enrolment_start_stage CHECK (start_stage IN ('medical', 'written', 'training', 'trial'));

COMMENT ON COLUMN enrolment.start_stage IS 'licence stage the student joined at (earlier stages done before enrolling)';
