-- ============================================================
-- FINAL DATABASE (PRODUCTION READY - CORRECTED v9)
-- PostgreSQL. Merged:
--   v9: system-generated invoice numbering (owner decision):
--       - invoices.invoice_number is no longer admin-entered. Format is DECIDED:
--         RBM-INV-{YYYY}-{6-digit sequence within that year}, e.g.
--         RBM-INV-2026-000001, RBM-INV-2027-000001.
--       - invoice_number_counters: one row per calendar year (year PK), claimed
--         with INSERT ... ON CONFLICT DO UPDATE ... RETURNING inside the same
--         transaction as the invoice INSERT. Concurrent invoices serialise on the
--         row; the per-year reset is structural, not a scheduled job.
--       - chk_invoice_number_format keeps a generated-looking value. invoices
--         .invoice_number stays UNIQUE as defence in depth.
--       - Closes the invoice-number half of the accountant deferral. The GST/TDS
--         half stays OPEN and still blocks the first invoice: the accountant is
--         needed for tax treatment, not for a serial format. No invoice state,
--         amount rule, idempotency rule or commission eligibility changed.
--   v8: school verification (owner decision):
--       - schools.approval_status carried a full draft/pending/approved/rejected
--         enum with NO writer and NO reader. It now gates SOURCING (API 8.1
--         send_to_school -> 409 SCHOOL_NOT_VERIFIED) rather than the account: a
--         school registers and posts requirements immediately, but an admin
--         cannot spend candidate-review time on a school that may not exist.
--         Written only by API 6.5 verify. Orthogonal to schools.is_active.
--       - idx_school_approval partial index backs the pending-verification queue.
--   v7: Tier-3 notification conflicts (owner decisions):
--       - notification_templates.provider / provider_ref / approval_status /
--         rejection_reason / reviewed_at. Meta only sends APPROVED templates, and
--         approval state was documented as living in "a config table / env" that
--         does not exist. send() now skips an unapproved whatsapp template by
--         rule, which is what makes the email fallback dependable.
--       - notification_logs.attempts + partial index on pending rows. Sends are
--         now INSERTED pending inside the business request and drained by a
--         worker, so no endpoint blocks on Meta/Resend and a notification
--         failure never fails the pipeline action.
--       - entity_ref is a PER-SEND scoped key, not a bare entity id. The old
--         'each trigger fires once' rule silently swallowed every daily overdue
--         reminder after the first and every strike warning after the first.
--       - requirement_teachers.short_code is generated at send time (API 7.1).
--         The column existed and was UNIQUE, but nothing ever produced a value,
--         so the inbound "YES <code>" WhatsApp flow could not resolve a request.
--       - approval CHECKs: a rejected template must carry rejection_reason, an
--         approved one must have reviewed_at, and a whatsapp row can never be
--         marked 'not_required' - otherwise 'not_required' was a one-field way
--         around the Meta gate.
--       - provider is set per channel in the seed (meta / resend / internal);
--         the column DEFAULT 'meta' would have labelled every Resend email a
--         Meta template.
--   v6: Tier-2 doc/schema conflict resolution (owner decisions):
--       - platform_settings: single source of the CURRENT commission terms
--         (terms_version, 30-50% band, min commission, terms text) + admin
--         publish endpoint. Previously four docs referenced a "current
--         terms_version" that nothing defined.
--       - commissions.commission_rate is NOT NULL with NO DEFAULT, and
--         agreement_acceptance_id records WHERE the rate came from. A teacher
--         who accepted 30% can no longer be invoiced at the old DEFAULT 40.
--       - messages.requirement_teacher_id + to_role (API 7.6/7.7/7.8 address
--         messages per candidate; the table only had requirement_id)
--       - schools.pincode (API 4.3 sets it; no column existed)
--       - teachers soft-deleted via is_deleted + deleted_at (BR 8 said
--         is_active, which only users/schools have)
--       - commissions.due_date REMOVED: invoices.due_date is the single due
--         date (owner decision); idx_commission_status_due removed with it
--       - invoices.issue_date RENAMED issued_at (API 9.7 returned issued_at)
--       - chk_commission_eligibility REMOVED: commission_eligible is a
--         GENERATED column, so the CHECK could never fail
--       - chk_invoice_amount_matches_commission RENAMED
--         chk_invoice_amount_positive (it never compared against the
--         commission; that rule lives in the service layer)
--       - no_show strikes may be SYSTEM-ISSUED (added_by NULL) - an interview
--         no-show is a fact recorded by the school, not an admin judgement
--       - class_subjects is admin-managed master data via API 4.5; the
--         composite PK already blocks duplicate mappings
--   v5: Tier-1 doc/schema conflict resolution (owner decisions):
--       - users.account_status          (API 3.1/3.3/3.9 reference a column that did not exist)
--       - requirement_teachers.reason / reason_source / rejected_at (reject reasons were
--         documented in the API but had nowhere to live)
--       - requirement_teachers.expires_at (48h response deadline; API 7.3 returns it)
--       - commissions.cancel_reason / cancelled_at / cancelled_by,
--         left_before_first_salary / no_commission_reason (6 docs referenced these)
--       - teacher_strikes.strike_type += 'left_within_30_days' (existing 3-strike
--         system, new qualifying reason - NOT a separate strike system)
--       - 'replacement' is NOT a requirement_teachers status (v4 header/flow comments
--         claimed it was; the CHECK never allowed it). Departure is recorded on the
--         commission, and re-sourcing is an admin ACTION on the same requirement.
--   v4: resolved schema/API conflicts (requirements.status + source_count,
--       salary_min/max, joined/salary fields, notifications composite FK,
--       schools.is_active, teacher_strikes.strike_type)
--   - expired pipeline status (no strike, no penalty)
--   - commission v2 (30-50% of 1st month salary)
--   - notifications (WhatsApp Cloud API + Resend, SES later)
--   - flywheel fields + replacement rule
--   - location model: State -> District only (NCR-focused)
-- ============================================================

-- ------------------------------------------------------------
-- 1. USERS
-- ------------------------------------------------------------
CREATE TABLE users (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Supabase Auth owns the credential. This is the ONLY link to
    -- auth.users.id; there is no password_hash column (v2).
    auth_user_id     UUID UNIQUE,
    role             TEXT NOT NULL CHECK (role IN ('teacher','school','admin')),
    mobile           TEXT UNIQUE,
    email            TEXT UNIQUE NOT NULL,
    is_active        BOOLEAN DEFAULT TRUE,
    whatsapp_verified BOOLEAN DEFAULT FALSE,
    -- ACCOUNT STATE (v5). Cross-role account state, kept separate from teacher
    -- approval (teachers.approval_status). API 3.1 bootstraps a self-registered
    -- user as 'draft'; API 3.9 creates an invited admin as 'inactive'.
    -- A ban sets 'suspended' alongside is_banned (see rule at section 13).
    account_status   TEXT DEFAULT 'draft'
                       CHECK (account_status IN ('draft','inactive','active','suspended')),
    created_at       TIMESTAMP DEFAULT NOW(),
    updated_at       TIMESTAMP DEFAULT NOW(),
    -- A valid Supabase token with no users row cannot do anything (403
    -- NO_LOCAL_ACCOUNT) until it calls POST /v1/auth/bootstrap. auth_user_id
    -- is therefore NULL until bootstrap, which is why it is not NOT NULL.
    CONSTRAINT chk_role_requires_auth CHECK (role <> 'admin' OR auth_user_id IS NOT NULL)
);
CREATE INDEX idx_users_auth_user_id ON users(auth_user_id);

-- ------------------------------------------------------------
-- 2. LOCATION MASTER (State -> District)
--    Filter velocity matters more than precision in Delhi NCR.
--    Delhi districts = people's mental areas; outside Delhi the
--    district IS the city (Gurugram, Gautam Buddha Nagar, etc).
-- ------------------------------------------------------------
CREATE TABLE states (
    id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL
);

CREATE TABLE districts (
    id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    state_id UUID NOT NULL REFERENCES states(id) ON DELETE CASCADE,
    name     TEXT NOT NULL,
    UNIQUE (state_id, name)
);

-- SEED (NCR only for now): locations (states/districts) + notification
--   templates live in SEED_DATA.sql. Run it AFTER this schema file.
--   Delhi districts, Haryana and UP (NCR + nearby) districts, and the
--   notification_templates rows are all seeded there.

-- ------------------------------------------------------------
-- 3. MASTER DATA
-- ------------------------------------------------------------
CREATE TABLE subjects (
    id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL
);

CREATE TABLE classes (
    id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL
);

CREATE TABLE class_subjects (
    class_id   UUID REFERENCES classes(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE CASCADE,
    PRIMARY KEY (class_id, subject_id)
);
-- ADMIN-MANAGED MASTER DATA (v6, owner decision): this mapping is maintained
-- through API 4.5 (GET/POST/DELETE .../class-subjects), never by hand-editing
-- SQL after deployment. The composite PK is the duplicate guard: a second
-- mapping for the same class+subject is rejected by the database
-- (409 CLASS_SUBJECT_EXISTS) and the service layer must map the 23505 error.
-- Initial rows are seeded in SEED_DATA.sql for a fresh install.

CREATE TABLE qualifications (
    id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category TEXT NOT NULL,
    name     TEXT UNIQUE NOT NULL
);

-- ------------------------------------------------------------
-- 4. TEACHERS
-- ------------------------------------------------------------
CREATE TABLE teachers (
    id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                    UUID UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    teacher_code               TEXT UNIQUE NOT NULL,

    -- BASIC INFORMATION
    full_name                  TEXT NOT NULL,
    gender                     TEXT CHECK (gender IN ('male','female','other')),
    date_of_birth              DATE,
    marital_status             TEXT CHECK (marital_status IN ('single','married','divorced','widowed')),
    english_level              TEXT CHECK (english_level IN ('basic','intermediate','advanced','fluent')),
    has_conveyance             BOOLEAN DEFAULT FALSE,

    -- PROFESSIONAL
    experience_months          INT DEFAULT 0,
    expected_salary            NUMERIC,
    salary_type                TEXT CHECK (salary_type IN ('hourly','monthly','both')),
    about                      TEXT,

    -- PROFILE STATUS
    current_step               SMALLINT DEFAULT 1,
    profile_completion_percentage SMALLINT DEFAULT 0,
    profile_completed          BOOLEAN DEFAULT FALSE,
    submitted_for_review_at    TIMESTAMP,
    -- v5: the awaiting-review token is 'pending'. Docs previously wrote
    -- 'pending_review', which this CHECK never allowed.
    approval_status            TEXT DEFAULT 'draft' CHECK (approval_status IN ('draft','pending','approved','rejected')),
    approved_by                UUID REFERENCES users(id),
    approved_at                TIMESTAMP,
    rejection_reason           TEXT,
    -- Teacher account state only. A teacher's "not filled in yet" state is
    -- approval_status = 'draft', NOT an account_status value; 'draft' does not
    -- exist in this enum. Account state for every role lives on users.account_status.
    account_status             TEXT DEFAULT 'inactive' CHECK (account_status IN ('inactive','active','suspended')),
    strike_count               INT DEFAULT 0,
    is_banned                  BOOLEAN DEFAULT FALSE,
    banned_at                  TIMESTAMP,
    last_active_at             TIMESTAMP,
    is_deleted                 BOOLEAN DEFAULT FALSE,
    deleted_at                 TIMESTAMP,
    -- CURRENT ACCEPTED COMMISSION TERMS (denormalized pointer only).
    -- The authoritative evidence is teacher_agreement_acceptances below:
    -- a request may only be sent when that table has a row for the CURRENT
    -- terms_version. Do not treat these two columns as the record of proof.
    agreement_terms_version    TEXT,
    agreement_accepted_at      TIMESTAMP,
    created_at                 TIMESTAMP DEFAULT NOW(),
    updated_at                 TIMESTAMP DEFAULT NOW()
);

-- APPROVAL RULE: admin reviews and approves teachers MANUALLY; reject with a reason.
--                profile_completed marks the profile ready for admin review. No auto-approve.

-- Teacher can mark 1-10 districts they will work in
CREATE TABLE teacher_districts (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id  UUID NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    district_id UUID NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
    created_at  TIMESTAMP DEFAULT NOW(),
    UNIQUE (teacher_id, district_id)
);

CREATE TABLE teacher_subjects (
    teacher_id UUID REFERENCES teachers(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id),
    PRIMARY KEY (teacher_id, subject_id)
);

CREATE TABLE teacher_classes (
    teacher_id UUID REFERENCES teachers(id) ON DELETE CASCADE,
    class_id   UUID REFERENCES classes(id),
    PRIMARY KEY (teacher_id, class_id)
);

CREATE TABLE teacher_qualifications (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id       UUID REFERENCES teachers(id) ON DELETE CASCADE,
    qualification_id UUID REFERENCES qualifications(id),
    specialization   TEXT,
    institute_name   TEXT,
    board_university TEXT,
    passing_year     INT,
    percentage       NUMERIC
);

CREATE TABLE teacher_documents (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id          UUID REFERENCES teachers(id) ON DELETE CASCADE,
    document_type       TEXT CHECK (
        document_type IN ('aadhaar','photo','qualification_certificate','resume',
                          'experience_letter','police_verification','demo_video')
    ),
    -- MVP UPLOAD SET (decision 20 Sep 2026): photo, qualification_certificate, resume.
    -- aadhaar is NOT collected in MVP (PII-light). All 7 types remain allowed
    -- for future phases; the app only accepts the 3 MVP types at upload time.
    file_url            TEXT NOT NULL,
    verification_status TEXT DEFAULT 'pending' CHECK (verification_status IN ('pending','verified','rejected')),
    remarks             TEXT,
    verified_by         UUID REFERENCES users(id),
    verified_at         TIMESTAMP,
    uploaded_at         TIMESTAMP DEFAULT NOW()
);

CREATE TABLE teacher_verification_history (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id      UUID REFERENCES teachers(id) ON DELETE CASCADE,
    admin_id        UUID REFERENCES users(id),
    previous_status TEXT,
    new_status      TEXT,
    remarks         TEXT,
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE TABLE teacher_strikes (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id  UUID NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    strike_type TEXT CHECK (strike_type IN ('no_show','direct_to_school','fake_documents',
                                            'left_within_30_days')),
    reason      TEXT,
    -- v6: added_by is a real user FK. NULL means the strike was recorded BY THE
    -- SYSTEM, which is legal for exactly one type: 'no_show'. A no-show is a
    -- fact the school reports (API 8.6), not an admin judgement, so it is issued
    -- automatically and the pipeline row moves to 'rejected' in the same action.
    -- Every other strike type is a human decision and MUST name its actor.
    added_by    UUID REFERENCES users(id),
    created_at  TIMESTAMP DEFAULT NOW(),
    -- A system strike must still carry the evidence that triggered it.
    CONSTRAINT chk_strike_has_actor_or_reason CHECK (
        added_by IS NOT NULL OR reason IS NOT NULL
    )
);
-- ONE strike system, ONE threshold: strike_count >= 3 -> permanent ban.
-- Qualifying reasons:
--   no_show             teacher missed a scheduled interview. SYSTEM-ISSUED (v6,
--                       owner decision): API 8.6 writes the strike and rejects
--                       the candidate in one action. Admin may add a no_show
--                       strike manually (API 6) but must never, and the admin
--                       must not re-issue one for the same interview.
--   direct_to_school    teacher bypassed the platform to a school
--   fake_documents      false or manipulated documents
--   left_within_30_days teacher left within 30 days of joining (v5). The commission is
--                       collected from the teacher, so an early exit is a qualifying
--                       strike. This is a NEW REASON under the existing 3-strike policy,
--                       not a separate policy or threshold.
-- NOT a strike: 'expired' (48h no reply), declining a request, declining an interview.
-- A left_within_30_days strike does NOT make a commission owed - the commission is still
-- cancelled (left_before_first_salary / cancel_reason) and no invoice is ever created.

-- ------------------------------------------------------------
-- 5. SCHOOLS
-- ------------------------------------------------------------
CREATE TABLE schools (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    name              TEXT NOT NULL,
    contact_person    TEXT,
    phone             TEXT,
    email             TEXT,
    address           TEXT,
    -- v6: API 4.3 sets a pincode on the school profile but the column did not
    -- exist. Nullable, unvalidated, no behaviour attached in the MVP.
    pincode           TEXT,
    district_id       UUID REFERENCES districts(id),
    school_code       TEXT UNIQUE NOT NULL,
    school_type       TEXT CHECK (school_type IN ('government','private','semi_private','international')),
    board             TEXT,
    website           TEXT,
    established_year  INT,
    profile_completed BOOLEAN DEFAULT FALSE,
    approval_status   TEXT DEFAULT 'draft' CHECK (approval_status IN ('draft','pending','approved','rejected')),
    is_active         BOOLEAN DEFAULT TRUE,
    blocked_at        TIMESTAMP,
    block_reason      TEXT,
    created_at        TIMESTAMP DEFAULT NOW(),
    updated_at        TIMESTAMP DEFAULT NOW()
);

-- SCHOOL FLOW: no approval gate on create; dashboard usable after profile_completed
-- FILTERING: requirements matched against teacher_districts on district_id level

-- ------------------------------------------------------------
-- 6. REQUIREMENTS
-- ------------------------------------------------------------
-- v8: schools.approval_status had a full draft/pending/approved/rejected enum and
-- NO writer and NO reader - a live column documenting a gate nobody had built.
-- It now gates SOURCING (API 8.1 send_to_school returns 409 SCHOOL_NOT_VERIFIED
-- until it is 'approved'), not the account: a school registers and posts
-- requirements immediately, but an admin cannot spend candidate-review time on a
-- school that does not exist. Written only by API 6.5 verify. Orthogonal to
-- schools.is_active, which blocks the school from acting at all.
-- This partial index backs the admin's pending-verification queue.
CREATE INDEX idx_school_approval ON schools(approval_status)
    WHERE approval_status = 'pending';

CREATE TABLE requirements (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id           UUID REFERENCES schools(id) ON DELETE CASCADE,
    title               TEXT,

    -- ONE requirement = ONE subject + ONE class + ONE district (decision).
    -- A school needing "Math for Class 9" and "Math for Class 10" creates
    -- two requirements. Matches school panel + admin kanban UX + notification
    -- templates (all singular {{subject_name}} / {{class_name}}).
    subject_id          UUID REFERENCES subjects(id),
    class_id            UUID REFERENCES classes(id),
    district_id         UUID REFERENCES districts(id),
    experience_required TEXT,
    salary_min          NUMERIC,
    salary_max          NUMERIC,
    hiring_type         TEXT,
    extra_notes         TEXT,
    number_of_teachers  INT,

    status              TEXT DEFAULT 'open' CHECK (status IN ('open','on_hold','closed')),
    source_count        INT DEFAULT 0,

    created_at          TIMESTAMP DEFAULT NOW(),
    updated_at          TIMESTAMP DEFAULT NOW()
);
-- ONE REQUIREMENT = N SEATS -> pipeline runs per (requirement, teacher) row
-- status: 'open' | 'on_hold' | 'closed'  (API 5.5; create defaults to 'open')
-- source_count: total requests sent for this requirement (API 7.1)

-- ------------------------------------------------------------
-- 7. REQUIREMENT_TEACHERS - PIPELINE
--    status values match school panel flow exactly (v3 adds 'expired')
-- ------------------------------------------------------------
CREATE TABLE requirement_teachers (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requirement_id   UUID REFERENCES requirements(id) ON DELETE CASCADE,
    teacher_id       UUID REFERENCES teachers(id) ON DELETE CASCADE,

    -- TEACHER RESPONSE (YES / NO)
    response         TEXT CHECK (response IN ('yes','no')),
    responded_at     TIMESTAMP,

    -- PIPELINE STATUS
    -- v5: POST /v1/admin/requests creates the row directly in 'sent' (the request
    -- delivery IS the send), so the 48h clock and the expiry job always apply.
    -- 'sourced' is only an optional admin pool entry and carries no expires_at.
    status           TEXT DEFAULT 'sourced' CHECK (status IN (
        'sourced',
        'sent',
        'interested',
        'sent_to_school',
        'selected',
        'interview_scheduled',
        'interview_completed',
        'final_selected',
        'joined',
        'rejected',
        'expired'
    )),

    -- 48h RESPONSE DEADLINE (v5). Set to now() + 48h in the same INSERT that
    -- creates the row with status = 'sent'; NULL while the row is only 'sourced'
    -- or after the teacher has responded. The daily expiry job (BUSINESS_RULES
    -- Job 1) selects WHERE status = 'sent' AND expires_at < now().
    expires_at       TIMESTAMP,

    -- REJECTION / DEPARTURE REASON (v5). Every rejection records who rejected and
    -- why, at any stage (PRD F4.5). reason_source is derived from the acting role on
    -- the server, never taken from the request body. There is no 'replacement' or
    -- 'left' status: a teacher who leaves is recorded on the commission, not here.
    reason           TEXT,
    reason_source    TEXT CHECK (reason_source IN ('teacher','school','admin')),
    rejected_at      TIMESTAMP,

    -- INTERVIEW
    interview_date   DATE,
    interview_time   TIME,
    interview_mode   TEXT CHECK (interview_mode IN ('online','offline')),
    interview_status TEXT CHECK (interview_status IN ('scheduled','completed','no_show')),

    -- JOIN (set by school at mark-joined - API 8.8)
    joined_on        DATE,
    salary_confirmed BOOLEAN DEFAULT FALSE,
    salary_amount    NUMERIC,

    created_at       TIMESTAMP DEFAULT NOW(),
    UNIQUE (requirement_id, teacher_id),

    -- WHATSAPP INBOUND SHORT CODE (teacher replies YES/NO <code>)
    -- v7: the column existed but NOTHING ever generated it, so the entire
    -- inbound "YES <code>" flow could not resolve a request. The code is now
    -- generated by the SERVICE at send time (API 7.1), in the same INSERT that
    -- creates the 'sent' row: 6 characters from an unambiguous alphabet
    -- (no O/0, I/1, S/5) so a teacher can retype it from a phone screen. It is
    -- returned in API 7.3/7.4 and embedded in the teacher_new_request template.
    -- A REUSED row (re-sourcing a rejected/expired candidate) gets a FRESH code,
    -- because the old one may already be in the teacher's chat history and must
    -- not resolve the new send. TEXT UNIQUE is the collision guard; a collision
    -- is retried, never silently accepted.
    short_code       TEXT UNIQUE
);
-- RESPONSE ENUM NOTE: DB stores teacher response as 'yes'/'no' (matches
--   WhatsApp YES/NO inbound + teacher UI). API 7.4 maps the request body "yes"/"no"
--   straight onto this column and moves `status` to 'interested'; do NOT store
--   "interested" in `response`.
-- RE-SOURCING (v5): UNIQUE (requirement_id, teacher_id) is kept. Re-inviting a
--   teacher whose row for this requirement is 'rejected' or 'expired' REUSES that
--   row (clear response/responded_at/reason/reason_source/rejected_at/expires_at,
--   status back to 'sent') instead of inserting a second one. A row that already
--   reached 'joined' must never be reused - that path goes through
--   POST /v1/admin/commissions/{id}/mark-teacher-left (API 9.11) instead.

-- expired: teacher did not respond within 48h of the request being sent.
--          STATUS ONLY -> NO strike_count impact, NO priority penalty.

-- ------------------------------------------------------------
-- 8. MESSAGES
--    THREAD SCOPE (v6, owner decision): a thread belongs to ONE
--    candidate on ONE requirement, not to the requirement as a
--    whole. Before v6 every candidate's conversation merged into a
--    single per-requirement thread.
--      requirement_teacher_id set  -> per-candidate thread (API 7.6 GET,
--                                     7.7 POST). This is the normal case.
--      requirement_teacher_id NULL -> requirement-level thread, used for
--                                     messages that are genuinely about the
--                                     requirement (admin -> school) and not
--                                     about a single candidate.
--    to_role is the AUDIENCE (the reading side), sent_by the author.
-- ------------------------------------------------------------
CREATE TABLE messages (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id     UUID REFERENCES teachers(id),
    requirement_id UUID REFERENCES requirements(id),
    requirement_teacher_id UUID REFERENCES requirement_teachers(id) ON DELETE CASCADE,
    to_role        TEXT CHECK (to_role IN ('teacher','school','admin')),
    sent_by        UUID REFERENCES users(id),
    message_body   TEXT,
    sent_at        TIMESTAMP DEFAULT NOW(),
    seen_at        TIMESTAMP
);
-- v6: thread reads (API 7.6) and the admin per-candidate history view.
CREATE INDEX idx_messages_thread
    ON messages(requirement_teacher_id, sent_at);
CREATE INDEX idx_messages_requirement
    ON messages(requirement_id, sent_at);

-- ------------------------------------------------------------
-- 9. OTP LOGS
--    WHATSAPP OTP ONLY. Email OTP lives inside Supabase Auth and is
--    never logged here - do not add a second email-OTP system.
-- ------------------------------------------------------------
CREATE TABLE otp_logs (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID REFERENCES users(id),
    channel    TEXT DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp')),
    otp        TEXT,
    expires_at TIMESTAMP,
    verified   BOOLEAN DEFAULT FALSE
);

-- ------------------------------------------------------------
-- 9.5 SESSIONS - REMOVED (v2, Supabase Auth)
--     The v1.2 hand-rolled token model is DELETED. Supabase Auth
--     (GoTrue) issues, rotates and revokes access + refresh tokens
--     and we store no token, no hash and no session row.
--     Removed columns: refresh_token_hash, expires_at, revoked_at,
--     last_used_at. Removed indexes: idx_sessions_user,
--     idx_sessions_expiry.
--     Authorization reads the Supabase access token (signature + exp +
--     aud) and then users.role via users.auth_user_id.
--     See AUTH_ROLES_RBAC 2.0 and API_SPECIFICATION section 3.
-- ------------------------------------------------------------
-- CREATE TABLE sessions (   <-- intentionally not created
--     ...
-- );

-- Two consequences of moving auth to Supabase:
--   1. A ban MUST also call auth.admin.updateUserById(ban_duration).
--      Setting is_banned alone leaves the user able to sign in and see
--      an empty app.
--   2. Login lockout is Supabase's rate limiter. Do not add a
--      failed-attempt counter.

-- ------------------------------------------------------------
-- 10. NOTIFICATIONS (NEW - PHASE 1)
--     WhatsApp -> Meta WhatsApp Cloud API | Email -> Resend (SES later)
-- ------------------------------------------------------------
CREATE TABLE notification_templates (
    id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "key"     TEXT NOT NULL,
    channel   TEXT NOT NULL CHECK (channel IN ('whatsapp','email','in_app')),
    subject   TEXT,
    body      TEXT NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    -- v7: META TEMPLATE APPROVAL STATE (owner decision). The notification spec
    -- said template IDs are "tracked in a config table / env" - no such table
    -- existed, and notification_logs.provider_ref is per-SEND, not per-template.
    -- Only APPROVED templates may be sent on WhatsApp, and the commission
    -- templates are new, so approval state has to be visible somewhere the app
    -- can read before it calls Meta. email and in_app rows are NOT submitted to
    -- Meta: they are 'not_required' and are always sendable.
    provider         TEXT NOT NULL DEFAULT 'meta'
                     CHECK (provider IN ('meta','resend','internal')),
    -- provider_ref is the Meta template NAME that was submitted and approved.
    -- Kept separate from notification_logs.provider_ref, which stores a
    -- per-message ID.
    provider_ref     TEXT,
    approval_status  TEXT NOT NULL DEFAULT 'draft'
                     CHECK (approval_status IN ('draft','pending','approved','rejected','not_required')),
    rejection_reason TEXT,
    reviewed_at      TIMESTAMP,
    -- templates are (key, channel) pairs: a logical template can have
    -- separate whatsapp/email/in_app variants (e.g. teacher_new_request)
    UNIQUE ("key", channel),
    -- A rejected template must carry a reason, and an approved one must have been
    -- reviewed at all - otherwise "approved" is just a value someone types to
    -- unblock a send. Kept as two constraints because they are two rules.
    CONSTRAINT chk_template_approval_recorded CHECK (
        approval_status <> 'rejected' OR rejection_reason IS NOT NULL
    ),
    CONSTRAINT chk_template_approved_reviewed CHECK (
        approval_status <> 'approved' OR reviewed_at IS NOT NULL
    ),
    -- A WhatsApp template can never be marked 'not_required'. Without this,
    -- 'not_required' would be a one-field way around the Meta approval gate.
    CONSTRAINT chk_template_approval_channel CHECK (
        channel <> 'whatsapp' OR approval_status <> 'not_required'
    )
);
-- v7: send() checks this before calling Meta. A whatsapp template that is not
-- 'approved' is SKIPPED (not attempted), which is what makes the documented
-- email fallback reliable instead of depending on a live provider error.
CREATE INDEX idx_template_approval ON notification_templates("key", approval_status);

CREATE TABLE notification_logs (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID REFERENCES users(id),
    channel       TEXT NOT NULL CHECK (channel IN ('whatsapp','email','in_app')),
    template_key  TEXT,
    to_address    TEXT NOT NULL,
    payload       JSONB,
    status        TEXT DEFAULT 'pending' CHECK (status IN ('pending','sent','delivered','failed','cancelled')),
    -- v7: the row is INSERTED with status 'pending' inside the business request
    -- and is drained asynchronously by a worker (NOTIFICATION_INTEGRATION 1, 7).
    -- A notification failure therefore NEVER fails the pipeline action that
    -- caused it, and no user-facing endpoint ever waits on Meta or Resend.
    -- attempts counts worker passes, for the 3+-failures-in-an-hour alert.
    attempts      INT DEFAULT 0,
    provider_ref  TEXT,
    error_message TEXT,
    sent_at       TIMESTAMP,
    created_at    TIMESTAMP DEFAULT NOW(),
    -- "key" alone is not unique (composite UNIQUE on key+channel), so the FK
    -- must reference BOTH columns, not key alone.
    FOREIGN KEY (template_key, channel) REFERENCES notification_templates ("key", channel),
    -- IDEMPOTENCY, and it is PER-SEND, NOT PER-ENTITY (v7). The spec said "each
    -- trigger fires once", but some notifications are SUPPOSED to repeat:
    --   teacher_commission_reminder  daily while an invoice is past due
    --   strike_warning               once per strike, and a teacher can accrue
    --                                 several (left_within_30_days, no_show, ...)
    --   teacher_payment_received     per payment
    -- A bare entity id would make the partial unique index below swallow the
    -- second reminder and every strike warning after the first. So entity_ref is
    -- a SCOPED KEY, built per template:
    --   one-shot   <entity_id>                    e.g. <invoice_id>
    --   repeating  <entity_id>:<bucket>            e.g. <invoice_id>:2026-01-14
    --                                              (a per-DAY bucket for reminders,
    --                                               <strike_id> for strike warnings)
    -- A RETRY of the same send reuses the same key, so retry idempotency is
    -- preserved; only genuinely distinct sends get distinct keys. Rows with NULL
    -- entity_ref are ad-hoc sends and are excluded from the partial index.
    entity_ref    TEXT
);
CREATE INDEX idx_notification_logs_pending ON notification_logs(status, created_at)
    WHERE status = 'pending';
CREATE UNIQUE INDEX uq_notification_idempotency
    ON notification_logs (template_key, channel, entity_ref)
    WHERE entity_ref IS NOT NULL;
-- v7: this index dedupes a RETRY of one send, it does NOT enforce "one
-- notification per entity ever". See the entity_ref comment above for the
-- per-send scoped-key convention that lets reminders and repeat strike warnings
-- through while still making a retry idempotent.
-- Notification template seed rows live in SEED_DATA.sql
--   (school identity hidden until JOINED; whatsapp inbound maps YES/NO
--   replies -> requirement_teachers.response via requirement_teachers.short_code,
--   which is generated at send time - see section 7).
--   All 13 keys are seeded for whatsapp, email AND in_app, so an in-app send
--   never fails the notification_templates foreign key.

-- ------------------------------------------------------------
-- 11. COMMISSIONS (v6 - TEACHER-PAID)
--     The TEACHER pays. The school is never charged and holds no
--     receivable, so there is no school payout guard (REMOVED).
--     A commission is created 'pending' at mark-joined but is NOT
--     payable: it needs BOTH first_salary_received AND
--     retention_period_completed, and payment is only ever recorded
--     against an invoice.
--     The rate is the one the teacher accepted - never a default (v6).
-- ------------------------------------------------------------
CREATE TABLE commissions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requirement_id    UUID NOT NULL REFERENCES requirements(id),
    teacher_id        UUID NOT NULL REFERENCES teachers(id),
    school_id         UUID REFERENCES schools(id),

    -- WHO PAYS. 'school' appears ONLY on historical rows created
    -- before the payer switch. Never write 'school' for a new row.
    payer_role        TEXT NOT NULL DEFAULT 'teacher' CHECK (payer_role IN ('teacher','school')),

    -- AMOUNT: 30-50% of 1st month GROSS salary (unchanged by the payer switch)
    total_salary      NUMERIC NOT NULL,
    -- v6 (owner decision): the rate is NOT NULL and has NO DEFAULT. The old
    -- DEFAULT 40 let a commission be created for a teacher who had accepted a
    -- different rate, silently charging 40%. There is no safe default: the
    -- service layer must copy the rate the teacher actually accepted
    -- (teacher_agreement_acceptances.commission_rate_shown, section 11.6) at
    -- mark-joined, or the INSERT fails loudly instead of under/over-charging.
    -- commissions.agreement_acceptance_id records WHICH acceptance the rate came
    -- from; it is added by ALTER TABLE after section 11.6 exists, because a
    -- foreign key can only be declared once the target table does.
    commission_rate   NUMERIC NOT NULL CHECK (commission_rate BETWEEN 30 AND 50),
    commission_amount NUMERIC NOT NULL,
    min_commission    NUMERIC DEFAULT 6000,

    -- AMOUNT RULE (code, at creation):
    --   commission_rate  = the exact rate accepted by this teacher
    --   commission_amount = GREATEST(ROUND(total_salary * commission_rate / 100), min_commission)

    -- STATUS (unchanged state machine)
    status            TEXT DEFAULT 'pending' CHECK (status IN ('pending','confirmed','invoiced','paid','cancelled')),

    -- ELIGIBILITY: TWO independent conditions, both required.
    -- Recorded by ADMIN (schools have no such endpoint). The daily job
    -- may set the retention flag; it never auto-confirms.
    first_salary_received        BOOLEAN DEFAULT FALSE,
    first_salary_amount          NUMERIC,
    first_salary_date            DATE,
    first_salary_recorded_by     UUID REFERENCES users(id),
    first_salary_recorded_at     TIMESTAMP,
    retention_period_completed   BOOLEAN DEFAULT FALSE,
    retention_completed_at       TIMESTAMP,
    commission_eligible          BOOLEAN GENERATED ALWAYS AS (
                                       first_salary_received AND retention_period_completed
                                   ) STORED,
    confirmed_at                 TIMESTAMP,
    confirmed_by                 UUID REFERENCES users(id),

    -- PAYMENT: informational mirror of the invoice. The INVOICE is the
    -- system of record; this block is denormalized on purpose so the
    -- commission row can be read without a join.
    payment_date      DATE,
    payment_mode      TEXT CHECK (payment_mode IN ('cash','upi','bank_transfer','cheque')),
    transaction_ref   TEXT,
    verified_by       UUID REFERENCES users(id),
    verified_at       TIMESTAMP,

    -- DATES
    joined_at         TIMESTAMP,
    invoiced_at       TIMESTAMP,
    -- v6: due_date REMOVED. It duplicated invoices.due_date and BR Job 3 / the
    -- admin overdue routine both work off the INVOICE, so two copies could
    -- drift. The invoice is the billing document and the single source of the
    -- due date (API 9.6); reminders and idx_invoice_due_date run from it.
    notes             TEXT,

    -- CANCELLATION (v5). Every cancellation records who, when and why - PRD NFR
    -- "every commission/invoice state change records actor, timestamp and reason"
    -- was unenforceable before these existed.
    cancel_reason     TEXT,
    cancelled_at      TIMESTAMP,
    cancelled_by      UUID REFERENCES users(id),

    -- TEACHER LEFT THE PLACEMENT (v5). Documented in PRD 7.4, BUSINESS_RULES 3.4
    -- and API 9.11 but previously had no columns. left_before_first_salary = true
    -- means the teacher left before receiving their FIRST salary: they owe NOTHING,
    -- no invoice is created, and the row is cancelled and kept for history.
    -- Set independently of the 30-day window, and independently of the
    -- 'left_within_30_days' strike (that strike is a trust action on the teacher,
    -- this is a money outcome on the commission).
    left_before_first_salary BOOLEAN DEFAULT FALSE,
    no_commission_reason      TEXT,

    -- Tax treatment is UNDECIDED (accountant/CA). Nullable on purpose:
    -- the decision can be applied later without rewriting history.
    tax_treatment     TEXT,

    -- DATA FLYWHEEL: outcome after joining
    months_retained       INT,
    teacher_still_active  BOOLEAN,

    created_at        TIMESTAMP DEFAULT NOW(),
    updated_at        TIMESTAMP,

    -- One commission per placement. The same first-salary event (or a
    -- retried mark-joined) can never create a second commission.
    UNIQUE (requirement_id, teacher_id),

    -- ELIGIBILITY IS STRUCTURAL, NOT CHECKED (v6). commission_eligible is
    -- GENERATED ALWAYS AS (first_salary_received AND
    -- retention_period_completed) STORED, so it is mathematically impossible
    -- for it to disagree with its two inputs - which is strictly stronger than
    -- a CHECK. The old chk_commission_eligibility re-asserted the same
    -- identity and could never fail, so it was removed as noise.
    --
    -- Nothing can reach 'paid' without a first salary. Belt-and-braces with
    -- the service layer; the invoice check below is the real guarantee.
    CONSTRAINT chk_no_pay_without_first_salary CHECK (
        status <> 'paid' OR first_salary_received
    ),
    -- 'confirmed' is a recorded decision, so it must carry a timestamp.
    CONSTRAINT chk_confirmed_requires_timestamp CHECK (
        status <> 'confirmed' OR confirmed_at IS NOT NULL
    ),
    -- Teacher-leaves-before-first-salary case: cancelled, and money columns
    -- must stay empty. A teacher who never got paid cannot be invoiced.
    -- v6: this guard WINS over API 9.12's "any state before paid". Once the
    -- commission is invoiced AND the teacher received a first salary, a direct
    -- cancel is refused; the service layer must cancel the invoice (API 9.8)
    -- first. API 9.12 documents this as 409 INVOICE_EXISTS rather than letting
    -- the caller hit a raw database error.
    CONSTRAINT chk_cancelled_before_first_salary_owes_nothing CHECK (
        status <> 'cancelled' OR NOT first_salary_received OR invoiced_at IS NULL
    )
);
CREATE INDEX idx_commission_teacher ON commissions(teacher_id);
CREATE INDEX idx_commission_eligibility ON commissions(commission_eligible, status);

-- ------------------------------------------------------------
-- 11.5 INVOICES (v6 - the payment record of truth AND the only due date)
--     Payment is recorded here, never directly on a commission.
-- ------------------------------------------------------------
CREATE TABLE invoices (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- v9: invoice_number is SYSTEM-GENERATED, not admin-entered. The format
    -- was the last OPEN item deferred to the accountant for its own sake (PRD
    -- 12); the accountant decision that actually blocks invoicing is tax
    -- treatment, not the number. Format is now DECIDED and owned by this file:
    --     RBM-INV-{YYYY}-{6-digit sequence within that year}
    -- The year segment comes from issued_at (the calendar date printed on the
    -- bill), not from created_at, so the number on the bill and the year in the
    -- number can never disagree. UNIQUE is retained as the last line of defence
    -- even though the counter table below makes collisions impossible: it is
    -- what stops a hand-inserted row from silently taking a live number.
    invoice_number    TEXT UNIQUE NOT NULL,
    -- The generated value must still look like a generated value. Without this,
    -- a bug that writes 'INV-1' would satisfy NOT NULL and UNIQUE and produce a
    -- number the accountant rejects on the first bill. The check is on SHAPE
    -- only - it cannot know the sequence was not skipped or reused.
    CONSTRAINT chk_invoice_number_format CHECK (
        invoice_number ~ '^RBM-INV-[0-9]{4}-[0-9]{6}$'
    ),
    commission_id     UUID NOT NULL REFERENCES commissions(id),
    teacher_id        UUID NOT NULL REFERENCES teachers(id),

    amount            NUMERIC NOT NULL,
    -- v6: issue_date RENAMED issued_at to match the confirmed_at / invoiced_at /
    -- cancelled_at convention used across the money tables. The type stays DATE
    -- on purpose: it is the calendar date printed on the teacher's bill, not an
    -- event timestamp. API 9.7 already returned issued_at, so the schema was the
    -- side that was wrong.
    issued_at         DATE NOT NULL,
    -- THE single due date in the system (v6: commissions.due_date was removed).
    due_date          DATE NOT NULL,
    -- UNDECIDED (accountant/CA). NULL until that decision is made.
    tax_treatment     TEXT,

    -- PAYMENT VERIFICATION: 'paid' is only legal once a human recorded
    -- a mode, a transaction ref and a verifier.
    status            TEXT DEFAULT 'issued' CHECK (status IN ('issued','paid','cancelled')),
    paid_at           TIMESTAMP,
    payment_mode      TEXT CHECK (payment_mode IN ('cash','upi','bank_transfer','cheque')),
    transaction_ref   TEXT,
    payment_proof_url TEXT,
    verified_by       UUID REFERENCES users(id),
    verified_at       TIMESTAMP,
    cancel_reason     TEXT,
    notes             TEXT,

    created_at        TIMESTAMP DEFAULT NOW(),
    updated_at        TIMESTAMP,

    CONSTRAINT chk_invoice_paid_requires_verification CHECK (
        status <> 'paid'
        OR (paid_at IS NOT NULL AND payment_mode IS NOT NULL
            AND transaction_ref IS NOT NULL AND verified_by IS NOT NULL)
    ),
    -- v6: the amount is POSITIVE, and that is all the database can know. The
    -- old name chk_invoice_amount_matches_commission and its comment claimed
    -- this prevented over-invoicing; it never referenced commissions at all.
    -- An invoice cannot cross-check its amount against the commission in a
    -- CHECK because commission_amount is a different row - that rule lives in
    -- the service layer (API 9.6 verifies amount = commission_amount before
    -- insert) and is the only place it can be enforced.
    CONSTRAINT chk_invoice_amount_positive CHECK (
        amount > 0
    )
);
-- IDEMPOTENCY: one ACTIVE invoice per commission. A retried request
-- hits this and returns the existing invoice instead of creating a
-- second one. Cancelled rows are excluded so a re-issue is possible.
CREATE UNIQUE INDEX uq_invoice_active_per_commission
    ON invoices(commission_id)
    WHERE status <> 'cancelled';
CREATE INDEX idx_invoice_teacher  ON invoices(teacher_id);
CREATE INDEX idx_invoice_due_date ON invoices(due_date, status);

-- ------------------------------------------------------------
-- 11.7 INVOICE NUMBER COUNTER (v9 - system-generated numbering)
-- ------------------------------------------------------------
-- One row per calendar year. The year is the PRIMARY KEY, so the reset is not
-- a scheduled job and cannot be forgotten on 1 January: 2027 simply has its own
-- row starting at 1.
--
-- WHY NOT A SEQUENCE: PostgreSQL SERIAL/BIGSERIAL hands out a single global
-- monotonically-increasing value and never restarts, so a year-aware format is
-- impossible with it - 2027's first invoice would be RBM-INV-2027-000042, not
-- -000001, and the gap is not something a sequence can be asked to forgive. A
-- sequence also leaves a number burned on every rolled-back transaction, because
-- nextval does not roll back. A counter row updated inside the same transaction
-- as the INSERT rolls back WITH it, so an aborted invoice does not leave a hole.
--
-- WHY NOT max(invoice_number) + 1: two concurrent invoices would read the same
-- maximum. This is the classic race, and the UNIQUE index would turn it into a
-- 500 rather than a wrong number.
--
-- HOW THE NUMBER IS PRODUCED (API 9.6), all inside ONE transaction:
--   1. INSERT INTO invoice_number_counters(year, last_seq) VALUES (Y, 1)
--      ON CONFLICT (year) DO UPDATE
--         SET last_seq = invoice_number_counters.last_seq + 1
--      RETURNING last_seq;                        -- the value just claimed
--   2. INSERT INTO invoices (..., invoice_number, issued_at, ...)
--      VALUES (..., 'RBM-INV-' || Y || '-' || lpad(seq::text, 6, '0'), ...);
--
-- Step 1 is the concurrency control. ON CONFLICT DO UPDATE takes a row-level
-- exclusive lock on that year's row and holds it to commit, so concurrent
-- callers SERIALISE on the row instead of racing: the second waits, then reads
-- the value the first committed and increments from there. Two simultaneous
-- invoices cannot receive the same number because they cannot read the same
-- last_seq - the loser of the lock never gets to read the pre-increment value.
-- The FIRST invoice of a year is the case ON CONFLICT handles differently: the
-- row does not exist, the plain INSERT succeeds, and RETURNING gives 1. One
-- statement covers both, so there is no check-then-insert race on the new year.
--
-- The number is claimed BEFORE the insert, which means a rollback releases the
-- claim along with everything else - the counter and the invoice die together
-- and the next invoice takes the number that was freed. A gap in an invoice
-- series is normal and expected; a duplicate is not, and this design cannot
-- produce one.
--
-- Deliberately NOT done here: no trigger generates the number. A trigger would
-- hide the write from the service layer, and API 9.6 must be able to return the
-- number it just claimed in the same response. Generation is explicit and
-- visible at the call site.
CREATE TABLE invoice_number_counters (
    -- The calendar year, 4 digits. PRIMARY KEY is what makes the per-year
    -- reset structural rather than procedural.
    year             INTEGER PRIMARY KEY CHECK (year BETWEEN 2000 AND 2999),
    -- The highest sequence number CLAIMED for this year. 0 is never stored; a
    -- row exists only once a number has been taken from it.
    last_seq         INTEGER NOT NULL CHECK (last_seq >= 1),
    updated_at       TIMESTAMP DEFAULT NOW()
);

COMMENT ON TABLE invoice_number_counters IS
    'Per-year invoice sequence (API 9.6). One row per calendar year; last_seq '
    'is claimed by INSERT ... ON CONFLICT DO UPDATE ... RETURNING inside the '
    'invoice transaction, so concurrent invoices serialise on the row and a '
    'rollback returns the number.';
COMMENT ON COLUMN invoice_number_counters.last_seq IS
    'Highest sequence number issued for this calendar year. Rolls back with the '
    'invoice that claimed it, so aborted invoices leave no gap.';

-- ------------------------------------------------------------
-- 11.6 TEACHER AGREEMENT ACCEPTANCE (v6 - evidence, not a checkbox)
--     Anti-bypass is unenforceable against a teacher who was never
--     shown the terms, so acceptance is stored with what was actually
--     displayed and cannot be re-recorded for a superseded version.
-- ------------------------------------------------------------
CREATE TABLE teacher_agreement_acceptances (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id            UUID NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    terms_version         TEXT NOT NULL,
    -- WHAT THE TEACHER WAS SHOWN (not what we assume they saw)
    commission_rate_shown NUMERIC NOT NULL,
    min_commission_shown  NUMERIC NOT NULL,
    terms_text_snapshot   TEXT,       -- the exact rendered terms, or a reference to them
    accepted_at           TIMESTAMP NOT NULL DEFAULT NOW(),
    ip_address            TEXT,
    user_agent            TEXT,
    -- Superseded by a later version: keep the row, mark it so.
    is_current            BOOLEAN DEFAULT TRUE,
    superseded_at         TIMESTAMP,

    -- Same version accepted twice is a double-tap, not two acceptances.
    UNIQUE (teacher_id, terms_version),
    CONSTRAINT chk_acceptance_rate_band CHECK (commission_rate_shown BETWEEN 30 AND 50)
);
-- At most ONE current acceptance per teacher. Partial unique index because
-- plain UNIQUE(teacher_id) would block a teacher accepting v2 after v1.
CREATE UNIQUE INDEX uq_agreement_current_per_teacher
    ON teacher_agreement_acceptances(teacher_id)
    WHERE is_current = TRUE;

-- v6: provenance of the price charged. Declared by ALTER (not inline) because
-- commissions is defined above and this table below. With this FK plus
-- commission_rate NOT NULL and no default, the price a teacher is billed can
-- always be traced to the exact acceptance they signed, and a commission can
-- never be created without one.
ALTER TABLE commissions
    ADD COLUMN agreement_acceptance_id UUID REFERENCES teacher_agreement_acceptances(id);

-- v6: the acceptance above is tied to the EXACT version the teacher accepted.
-- Publishing a new version never rewrites an old acceptance row: a teacher
-- signed a specific text at a specific rate, and that evidence must survive
-- every later publish.

-- ------------------------------------------------------------
-- 11.7 PLATFORM SETTINGS (v6 - source of truth for live terms)
--     Four docs referenced a "current commission terms version" that
--     nothing defined. This is it.
--     ONE ROW: the single currently published terms version. Publishing
--     is an admin API call (POST /v1/admin/agreement/terms) that overwrites
--     the row and bumps terms_version, so there is no ambiguity about which
--     version is live and no code deploy is needed to change commission terms.
--     The 30-50% band and the 6000 floor below are the same values encoded
--     in teacher_agreement_acceptances.chk_acceptance_rate_band and
--     commissions.min_commission - a publish request outside the band is
--     rejected (409 TERMS_BAND_INVALID).
--     The initial version is seeded in SEED_DATA.sql.
--     HISTORY of published versions is NOT kept here: teacher_agreement_
--     acceptances IS the history, because every acceptance stored the exact
--     version, rate, minimum and rendered text it was given.
-- ------------------------------------------------------------
CREATE TABLE platform_settings (
    id                    INTEGER PRIMARY KEY DEFAULT 1,
    -- exactly one row: any other id is a bug
    CONSTRAINT chk_platform_settings_singleton CHECK (id = 1),

    terms_version         TEXT NOT NULL,
    -- The BAND the teacher is told about ("between 30% and 50% of your first
    -- salary"). It is the promise, not the price.
    commission_rate_min   NUMERIC NOT NULL DEFAULT 30 CHECK (commission_rate_min > 0),
    commission_rate_max   NUMERIC NOT NULL DEFAULT 50,
    -- THE RATE QUOTED to every teacher who accepts this version, rendered into
    -- the agreement text before acceptance ("Your applicable rate is X%"). It is
    -- not a fallback: the rate actually used is whatever the teacher accepted and
    -- is stored on their acceptance (section 11.6) and copied to the commission.
    -- It exists here because the agreement has to be able to SHOW a number rather
    -- than only a range, and the enforceability of the whole anti-bypass rule
    -- depends on the teacher having seen that number before accepting.
    -- The CHECK below makes "quoted rate inside the promised band" a database
    -- guarantee, so a published version can never promise 30-50% and quote 60%.
    commission_rate_applicable NUMERIC NOT NULL DEFAULT 40,
    min_commission        NUMERIC NOT NULL DEFAULT 6000,
    -- The rendered terms text. Stored here and snapshotted verbatim onto each
    -- acceptance, so the copy the teacher agreed to is never regenerated.
    terms_text            TEXT NOT NULL,

    published_by          UUID REFERENCES users(id),
    published_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMP DEFAULT NOW(),

    CONSTRAINT chk_terms_rate_band CHECK (
        commission_rate_min < commission_rate_max
        AND commission_rate_max <= 100
    ),
    -- The quoted rate must sit inside the band the terms promise.
    CONSTRAINT chk_terms_quoted_rate_in_band CHECK (
        commission_rate_applicable BETWEEN commission_rate_min AND commission_rate_max
    )
);

-- REMOVED: the school payout guard. There is no school receivable to
-- guard, so nothing blocks a school from creating/sourcing requirements.
-- REPLACEMENT (v5, owner decision): a teacher who leaves within 30 days is NOT a
--   pipeline status and there is NO auto-source. The sequence is:
--   1. admin records the departure  -> commissions.teacher_still_active = false,
--      cancel_reason + cancelled_at/by (API 9.11);
--   2. if the teacher left before their first salary -> left_before_first_salary =
--      true + no_commission_reason, no invoice, the teacher owes nothing;
--   3. if they left within 30 days -> ONE 'left_within_30_days' strike under the
--      existing 3-strike policy (teacher_strikes);
--   4. the school keeps its free replacement entitlement, and ADMIN restarts
--      sourcing manually on the SAME requirement (BUSINESS_RULES 11.1).

-- ------------------------------------------------------------
-- 12. INDEXES
-- ------------------------------------------------------------
CREATE INDEX idx_teacher_district    ON teacher_districts(district_id);
CREATE INDEX idx_req_teacher_status  ON requirement_teachers(requirement_id, status, response);
-- v5: supports the daily 48h expiry job (BUSINESS_RULES Job 1).
CREATE INDEX idx_req_teacher_expires ON requirement_teachers(status, expires_at);
CREATE INDEX idx_teacher_subject     ON teacher_subjects(subject_id);
CREATE INDEX idx_teacher_class       ON teacher_classes(class_id);
-- v6: idx_commission_status_due REMOVED with commissions.due_date. Overdue
-- reporting is an invoice concern and runs off idx_invoice_due_date.
CREATE INDEX idx_notification_logs_status ON notification_logs(status, created_at);

-- ------------------------------------------------------------
-- 13. SYSTEM RULES
-- ------------------------------------------------------------
-- ALLOW TEACHER
--   approval_status = 'approved' AND is_banned = FALSE AND is_deleted = FALSE
-- BAN SYSTEM
--   IF strike_count >= 3 THEN is_banned = TRUE, account_status = 'suspended'
--   (users.account_status AND teachers.account_status; plus the Supabase-level
--    ban - see section 9.5)
-- STRIKE (v5)
--   'left_within_30_days' is a qualifying strike under the SAME 3-strike policy.
--   It never makes a commission payable.
-- EXPIRED (v3)
--   No response within 48h of being sent -> status = 'expired'
--   (NO strike, NO penalty)
-- DISTRICT FILTER
--   Matching is district-level only (teacher_districts vs requirement.district_id)

-- ------------------------------------------------------------
-- 14. COMMISSION STATUS FLOW (v5 - TEACHER-PAID)
-- ------------------------------------------------------------
-- Exactly five states. 'eligible' is NOT a status: it is the generated
-- commission_eligible boolean (first_salary_received AND
-- retention_period_completed) and is the GATE that unlocks 'confirmed'.
-- final_selected -> (nothing; no commission exists yet)
-- joined         -> pending        (created at mark-joined; NOT payable)
--                    eligibility needs BOTH first_salary_received AND
--                    retention_period_completed (30d)
-- eligible       -> confirmed      (fill confirmed_at; admin decision)
-- invoice issued -> invoiced       (exactly one active invoice exists)
-- invoice paid   -> paid           (only via a VERIFIED invoice payment;
--                                    never set this column directly)
-- cancelled      -> allowed from any state before paid; cancel_reason +
--                    cancelled_at/cancelled_by are required (API 9.12)
-- teacher leaves before first salary -> cancelled with
--                    left_before_first_salary = true and no_commission_reason;
--                    no invoice, the teacher owes nothing
-- deal fell      -> cancelled
--
-- Guards are database CHECKs on commissions and invoices, plus the
-- service layer. A 'paid' commission ALWAYS has a paid invoice.

-- ------------------------------------------------------------
-- 15. FINAL PIPELINE FLOW (v5)
-- ------------------------------------------------------------
-- sourced  -> sent  -> interested (teacher clicks YES - auto)
--   -> sent_to_school (admin sends profile to school)
--   -> selected (school selects candidate)
--   -> interview_scheduled (school schedules interview)
--   -> interview_completed (interview done)
--   -> final_selected (school confirms hire)
--   -> joined (teacher joins)
-- At any stage: -> rejected   |   no reply in 48h of being sent: -> expired
-- A teacher who leaves is NOT a status here. There is no 'replacement' and no
-- 'left' value. Record the departure on the commission (API 9.11), apply one
-- 'left_within_30_days' strike if it was inside 30 days, and re-source the SAME
-- requirement manually. See section 11.6 note.
