-- ============================================================
-- SEED DATA (run AFTER FINAL_DATABASE_CORRECTED_v2.sql)
-- PostgreSQL. Version 8.
--   1. Locations   (states, districts)
--   2. Notification templates (whatsapp + email, all keys approved-state 'draft')
--   2b. Email variants for teacher_interview_scheduled / teacher_interview_result
--   2c. teacher_payment_received (whatsapp + email)
--   2d. In-app variants for ALL keys
--   3. Qualifications
--   4. Classes
--   5. Subjects
--   6. Class-subject mapping
--   7. Published commission terms (platform_settings)
-- ============================================================
-- v8 NOTE: 'Gautam Buddha Nagar' is now an actual seeded row. The comment above used
--   to CLAIM all three of GBN / Noida / Greater Noida were seeded, but only Noida and
--   Greater Noida were. GBN is the official district that contains both, so anyone
--   filing or matching by the official district had no row to select and no overlap
--   could ever be computed against it. It is now seeded alongside the two names
--   people actually use.
-- v7 NOTE ON APPROVAL STATE: WhatsApp templates are seeded 'draft' and will NOT
--   send until an admin submits them to Meta and sets approval_status = 'approved'
--   (API 10.4). Email and in_app rows are set 'not_required' and are sendable
--   immediately. This is the one deliberate step between seeding and go-live.

-- ------------------------------------------------------------
-- 1. LOCATIONS (states -> districts)
-- ------------------------------------------------------------
-- The seed seeds a SUPERSET of the launch geography, on purpose.
-- Launch geography is Delhi NCR only (PRD 3.1 / BUSINESS_RULES 5), which is 11 Delhi
-- districts + Gurugram, Faridabad, Noida, Ghaziabad. The Haryana and UP blocks below
-- additionally carry nearby non-NCR districts (Sonipat, Panipat, Rohtak, Jhajjar, Palwal,
-- Nuh, Rewari, Meerut, Hapur, Baghpat, Bulandshahr, Muzaffarnagar, Shamli) so a
-- teacher in one of those can be sourced without a schema change or an admin INSERT.
-- Unused master-data rows are inert: eligibility is district OVERLAP >= 1, so seeding a
-- district never puts an out-of-area teacher in front of a school. Trim these blocks
-- if the pilot is hard-limited to the NCR ring.
-- NOTE: 'Gautam Buddha Nagar' is the OFFICIAL district that contains Noida and Greater
--       Noida. All three are seeded as separate rows: the app is asked for in the words
--       people actually use ("Noida"), while admin reporting files under the official
--       district. GBN was previously claimed here but MISSING from the data, which would
--       have left it unselectable as a district and unmatchable in reports.

INSERT INTO states (name) VALUES
('Delhi'),
('Haryana'),
('Uttar Pradesh');

-- Delhi (11 Administrative Districts)
INSERT INTO districts (state_id, name)
SELECT s.id, c.name
FROM states s
CROSS JOIN (
    VALUES
    ('Central Delhi'),
    ('East Delhi'),
    ('New Delhi'),
    ('North Delhi'),
    ('North East Delhi'),
    ('North West Delhi'),
    ('Shahdara'),
    ('South Delhi'),
    ('South East Delhi'),
    ('South West Delhi'),
    ('West Delhi')
) AS c(name)
WHERE s.name = 'Delhi';

-- Haryana (NCR + nearby)
INSERT INTO districts (state_id, name)
SELECT s.id, c.name
FROM states s
CROSS JOIN (
    VALUES
    ('Gurugram'),
    ('Faridabad'),
    ('Sonipat'),
    ('Panipat'),
    ('Rohtak'),
    ('Jhajjar'),
    ('Palwal'),
    ('Nuh'),
    ('Rewari')
) AS c(name)
WHERE s.name = 'Haryana';

-- Uttar Pradesh (NCR + nearby)
INSERT INTO districts (state_id, name)
SELECT s.id, c.name
FROM states s
CROSS JOIN (
    VALUES
    
    ('Gautam Buddha Nagar'),
    ('Noida'),
    ('Greater Noida'),
    ('Ghaziabad'),
    ('Meerut'),
    ('Hapur'),
    ('Baghpat'),
    ('Bulandshahr'),
    ('Muzaffarnagar'),
    ('Shamli')
) AS c(name)
WHERE s.name = 'Uttar Pradesh';

-- ------------------------------------------------------------
-- 2. NOTIFICATION TEMPLATES
-- ------------------------------------------------------------
INSERT INTO notification_templates ("key", channel, subject, body) VALUES
  ('admin_new_requirement', 'email', 'New requirement created',
   'New requirement: {{subject_name}} - Class {{class_name}} at {{school_name}}. {{url}}'),
  ('teacher_new_request', 'whatsapp', NULL,
   'Hello {{teacher_name}}, you have a new teaching request for {{subject_name}} (Class {{class_name}}) in {{district_name}}. Salary {{salary}}. Reply YES {{short_code}} or NO {{short_code}} before {{expires_at}}. {{url}}'),
  ('teacher_new_request', 'email', 'New teaching request',
   'Hello {{teacher_name}}, you have a new teaching request for {{subject_name}} (Class {{class_name}}) in {{district_name}}. Salary {{salary}}. Reply YES {{short_code}} or NO {{short_code}} on the website or WhatsApp before {{expires_at}}. {{url}}'),
-- NOTE: school identity is hidden from teachers until JOINED (revealed only when
--       the teacher joins). Not shown at request, interview, or selection stages.
  ('admin_teacher_response', 'whatsapp', NULL,
   '{{teacher_name}} replied {{response}} to request from {{school_name}}. {{url}}'),
  ('school_candidate_sent', 'email', 'Candidates sent for review',
   '{{teacher_name}} sent for requirement {{subject_name}} (Class {{class_name}}). {{url}}'),
  ('teacher_interview_scheduled', 'whatsapp', NULL,
   'Interview scheduled: {{interview_date}} {{interview_time}} ({{interview_mode}}). Confirm. {{url}}'),
  ('teacher_interview_result', 'whatsapp', NULL,
   'Your interview was {{result}}. {{url}}'),
   ('teacher_joined', 'email', 'Teacher joined - commission pending',
    '{{teacher_name}} joined for {{subject_name}} (Class {{class_name}}). Commission {{commission_amount}} is pending and becomes payable only after the first salary AND the 30-day retention period. {{url}}'),
   ('teacher_commission_confirmed', 'whatsapp', NULL,
    'Good news {{teacher_name}}: your commission of {{commission_amount}} is now confirmed. It will be invoiced to you shortly. {{url}}'),
   ('teacher_commission_confirmed', 'email', 'Your placement commission is confirmed',
    'Hello {{teacher_name}}, your placement commission of {{commission_amount}} ({{commission_rate}}% of your first-month gross salary) is confirmed. An invoice will follow. {{url}}'),
   ('teacher_invoice_issued', 'whatsapp', NULL,
    'Invoice {{invoice_no}} for {{amount}} has been issued to you and is due on {{due_date}}. Payable by UPI/bank transfer. {{url}}'),
   ('teacher_invoice_issued', 'email', 'Your commission invoice',
    'Hello {{teacher_name}}, invoice {{invoice_no}} for {{amount}} has been issued and is due on {{due_date}}. {{url}}'),
   ('teacher_commission_reminder', 'whatsapp', NULL,
    'Reminder: invoice {{invoice_no}} for {{amount}} is due on {{due_date}}. Please clear it so your profile stays active. {{url}}'),
   ('teacher_commission_reminder', 'email', 'Commission payment reminder',
    'Reminder: invoice {{invoice_no}} for {{amount}} was due on {{due_date}}. Please clear it so your profile stays active. {{url}}'),
   ('otp_verification', 'whatsapp', NULL,
    'Your {{channel}} verification code is {{otp}}. Valid for 10 minutes.'),
   ('otp_verification', 'email', 'Your verification code',
    'Your {{channel}} verification code is {{otp}}. It is valid for 10 minutes.'),
   ('strike_warning', 'whatsapp', NULL,
    'Dear {{teacher_name}}, you received a {{strike_type}} strike ({{strike_count}}/3). Further violations may lead to removal. {{url}}'),
   ('strike_warning', 'email', 'Strike warning from RBMTutorHire',
    'Dear {{teacher_name}}, you received a {{strike_type}} strike ({{strike_count}}/3). Further violations may lead to removal from the platform. {{url}}'),
   ('teacher_joined_reveal', 'whatsapp', NULL,
    'Congratulations {{teacher_name}}! You have joined {{school_name}} as a {{subject_name}} (Class {{class_name}}) teacher. Placement commission: YOU are responsible for it (the school pays none). It is {{commission_rate}}% of your first-month gross salary, minimum INR {{min_commission}}, and becomes payable only after you receive your first salary AND complete the 30-day retention period. Terms version {{terms_version}}. {{url}}'),
   ('teacher_joined_reveal', 'email', 'You joined {{school_name}}',
    'Congratulations {{teacher_name}}! You have joined {{school_name}} as a {{subject_name}} (Class {{class_name}}) teacher. Placement commission: you are responsible for paying it; the school pays none. It is {{commission_rate}}% of your first-month gross salary with a minimum of INR {{min_commission}}, payable only once you have received your first salary and completed the 30-day retention period. Terms version {{terms_version}}. {{url}}');
-- NOTE: school_name appears ONLY in admin/school/internal templates
--   and in teacher_joined_reveal (revealed to the teacher at the JOINED stage only).
-- INBOUND: WhatsApp webhook maps teacher 'YES'/'NO' replies -> requirement_teachers.response
--   via requirement_teachers.short_code, which is GENERATED AT SEND TIME by the
--   service (API 7.1). The column existed but nothing ever produced a value, so
--   this flow could not resolve a request until v7.
-- RETIRED (v4, teacher-paid): school_invoice_reminder is REMOVED. The school is
--   never invoiced and never chased for money. Do not re-add it.
-- NOTE: 'otp_verification' /email is superseded by Supabase Auth's own email OTP
--   for the email channel. It is kept only because the WhatsApp template is the
--   verification path we own; drop the /email row if email OTP is never rendered.
--
-- APPROVAL STATE (v7): every WhatsApp row above is seeded approval_status = 'draft'
--   and must be submitted to Meta and marked 'approved' (API 10.4) before it will
--   send. Email and in_app rows are set 'not_required' by the UPDATE below - they
--   are not Meta templates. Nothing here is sendable on WhatsApp until an admin
--   reviews it; that is deliberate, not an oversight.
UPDATE notification_templates
SET approval_status = 'not_required', reviewed_at = NOW()
WHERE channel IN ('email', 'in_app');

-- ------------------------------------------------------------
-- 2b. EMAIL VARIANTS MISSING FOR TEACHER-FACING KEYS (v7)
-- ------------------------------------------------------------
-- The documented fallback is "WhatsApp fails or is unapproved -> send the email
-- variant of the SAME key". Two keys a teacher genuinely needs had no email row,
-- so for those the fallback silently did nothing: an interview schedule and an
-- interview result could be lost entirely if Meta was down or the template was
-- still pending approval. Both are added here.
--
-- NOT added: admin_teacher_response and school_candidate_sent. Those are
-- admin/school-side, already covered by email or by the dashboard, and inventing
-- admin copy is not worth an extra Meta approval. The fallback is therefore
-- documented as BEST-EFFORT, not guaranteed (NOTIFICATION_INTEGRATION 7).
INSERT INTO notification_templates ("key", channel, subject, body) VALUES
  ('teacher_interview_scheduled', 'email', 'Your interview is scheduled',
   'Hello {{teacher_name}}, your interview for {{subject_name}} (Class {{class_name}}) is scheduled for {{interview_date}} at {{interview_time}} ({{interview_mode}}). Please confirm in the app. {{url}}'),
  ('teacher_interview_result', 'email', 'Your interview result',
   'Hello {{teacher_name}}, your interview result is: {{result}}. {{url}}');
UPDATE notification_templates
SET approval_status = 'not_required', reviewed_at = NOW()
WHERE channel IN ('email', 'in_app');

-- ------------------------------------------------------------
-- 2c. PAYMENT RECEIPT (v7 - owner decision)
-- ------------------------------------------------------------
-- API 9.9 marks an invoice paid, which is the ONLY way a commission is ever
-- marked paid. Until now the teacher who had just handed over money received no
-- acknowledgement at all: the trigger matrix said "(no template in MVP)" and the
-- gap was tracked as an open item. A receipt is the natural counterpart to
-- teacher_invoice_issued and it is the moment the teacher most wants written
-- confirmation. entity_ref for this key is the invoice id, so one receipt per
-- invoice; a corrected re-entry of the same payment must reuse the same key
-- rather than send a second receipt.
INSERT INTO notification_templates ("key", channel, subject, body) VALUES
  ('teacher_payment_received', 'whatsapp', NULL,
   'Payment received: thank you {{teacher_name}}. We have recorded {{amount}} against invoice {{invoice_no}}, due {{due_date}}. Your placement commission is now marked paid. {{url}}'),
  ('teacher_payment_received', 'email', 'Payment received - thank you',
   'Hello {{teacher_name}}, we have received your payment of {{amount}} against invoice {{invoice_no}} (due {{due_date}}). Your placement commission is now marked paid. Keep this email for your records. {{url}}');

-- ------------------------------------------------------------
-- 2d. IN-APP VARIANTS FOR ALL KEYS (v7 - owner decision)
-- ------------------------------------------------------------
-- notification_logs.channel allows 'in_app' and API 10.3 (GET /v1/notifications)
-- serves it, but NOT ONE in_app row was seeded. Because notification_logs has a
-- composite FK to notification_templates("key", channel), every in-app send
-- would have failed on a missing template row - the channel was unusable as
-- documented. All keys are seeded for in_app so a teacher has a durable,
-- re-readable record of the messages that matter, especially money and strikes.
--
-- in_app rows carry no subject (the channel has no subject line) and the bodies
-- are the email text, with links retained so the app can deep-link.
INSERT INTO notification_templates ("key", channel, subject, body) VALUES
  ('admin_new_requirement', 'in_app', NULL,
   'New requirement: {{subject_name}} - Class {{class_name}} at {{school_name}}. {{url}}'),
  ('teacher_new_request', 'in_app', NULL,
   'You have a new teaching request for {{subject_name}} (Class {{class_name}}) in {{district_name}}. Salary {{salary}}. Reply YES {{short_code}} or NO {{short_code}} by {{expires_at}}. {{url}}'),
  ('admin_teacher_response', 'in_app', NULL,
   '{{teacher_name}} replied {{response}} to a request from {{school_name}}. {{url}}'),
  ('school_candidate_sent', 'in_app', NULL,
   '{{teacher_name}} sent for requirement {{subject_name}} (Class {{class_name}}). {{url}}'),
  ('teacher_interview_scheduled', 'in_app', NULL,
   'Interview scheduled for {{subject_name}} (Class {{class_name}}): {{interview_date}} at {{interview_time}} ({{interview_mode}}). Please confirm. {{url}}'),
  ('teacher_interview_result', 'in_app', NULL,
   'Your interview result is: {{result}}. {{url}}'),
  ('teacher_joined', 'in_app', NULL,
   '{{teacher_name}} joined for {{subject_name}} (Class {{class_name}}). Commission {{commission_amount}} is pending and becomes payable only after the first salary AND the 30-day retention period. {{url}}'),
  ('teacher_joined_reveal', 'in_app', NULL,
   'You have joined {{school_name}} as a {{subject_name}} (Class {{class_name}}) teacher. Placement commission: YOU are responsible for it (the school pays none). It is {{commission_rate}}% of your first-month gross salary, minimum INR {{min_commission}}, and becomes payable only after you receive your first salary AND complete the 30-day retention period. Terms version {{terms_version}}. {{url}}'),
  ('teacher_commission_confirmed', 'in_app', NULL,
   'Your commission of {{commission_amount}} ({{commission_rate}}% of your first-month gross salary) is confirmed. An invoice will follow. {{url}}'),
  ('teacher_invoice_issued', 'in_app', NULL,
   'Invoice {{invoice_no}} for {{amount}} has been issued to you and is due on {{due_date}}. Payable by UPI/bank transfer. {{url}}'),
  ('teacher_payment_received', 'in_app', NULL,
   'Payment received: thank you. We have recorded {{amount}} against invoice {{invoice_no}}. Your placement commission is now marked paid. {{url}}'),
  ('teacher_commission_reminder', 'in_app', NULL,
   'Reminder: invoice {{invoice_no}} for {{amount}} was due on {{due_date}}. Please clear it so your profile stays active. {{url}}'),
  ('otp_verification', 'in_app', NULL,
   'Your verification code is {{otp}}. Valid for 10 minutes.'),
  ('strike_warning', 'in_app', NULL,
   'You received a {{strike_type}} strike ({{strike_count}}/3). Further violations may lead to removal from the platform. {{url}}');
UPDATE notification_templates
SET approval_status = 'not_required', reviewed_at = NOW()
WHERE channel IN ('email', 'in_app');

-- v7: {{eligible_at}} was listed as a supported placeholder but no column and no
-- template body ever produced it. The moment money becomes owed is
-- commissions.confirmed_at (set by admin, API 9.4), so that is what the
-- confirmed template would use if it ever needs the date. Do not reintroduce
-- eligible_at without adding a real column for it.

-- ------------------------------------------------------------
-- 2f. SCHOOL VERIFICATION RESULT (v8 - owner decision)
-- ------------------------------------------------------------
-- API 6.5 verify sets schools.approval_status and gates API 8.1 send_to_school on it.
-- A school whose state silently changes from "cannot receive candidates" to "can" is
-- indistinguishable from a school that was never gated, so the decision is told to them.
-- EMAIL + in_app ONLY, deliberately: this is not a Meta template, so it adds nothing to
-- the 11-template approval task, and a school is identified by email long before a phone
-- number is verified on it.
INSERT INTO notification_templates ("key", channel, subject, body) VALUES
  ('school_verification_result', 'email', 'Your school account has been reviewed',
   'Hello, your school account on RBMTutorHire has been {{response}}. {{reason}} You can post requirements as normal. You will start receiving teacher profiles once your account is approved. {{url}}'),
  ('school_verification_result', 'in_app', NULL,
   'Your school account has been {{response}}. {{reason}} You can post requirements as normal. You will start receiving teacher profiles once your account is approved. {{url}}');
UPDATE notification_templates
SET approval_status = 'not_required', reviewed_at = NOW()
WHERE channel IN ('email', 'in_app');
-- {{response}} renders 'approved' or 'rejected'; {{reason}} is the admin's note (required on a
-- rejection, optional on an approval). entity_ref is the school id, so re-running verify for the
-- same decision reuses the key instead of sending a second copy.

-- ------------------------------------------------------------
-- 2g. PROVIDER PER CHANNEL (v7)
-- ------------------------------------------------------------
-- notification_templates.provider DEFAULTs to 'meta', so every non-WhatsApp row
-- inserted above would have claimed to be a Meta template. That matters now that
-- approval_status is meaningful: the columns describe how a message is actually
-- delivered, and a Resend email labelled 'meta' is a lie an on-call admin would
-- act on. Set it per channel rather than in each INSERT so a future row cannot
-- forget.
UPDATE notification_templates
SET provider = CASE channel
                  WHEN 'whatsapp' THEN 'meta'
                  WHEN 'email'    THEN 'resend'
                  ELSE 'internal'
                END
WHERE provider IS DISTINCT FROM CASE channel
                  WHEN 'whatsapp' THEN 'meta'
                  WHEN 'email'    THEN 'resend'
                  ELSE 'internal'
                END;
-- whatsapp rows stay 'draft' by design: only an admin review can set 'approved',
-- and the DB now REFUSES 'not_required' on a whatsapp row, so the gate cannot be
-- edited around. provider_ref is filled with the Meta template name at that point.

-- ------------------------------------------------------------
-- 3. QUALIFICATIONS
-- ------------------------------------------------------------
INSERT INTO qualifications (category, name) VALUES
-- Graduation
('Graduation', 'B.A.'),
('Graduation', 'B.Sc.'),
('Graduation', 'B.Com.'),
('Graduation', 'BBA'),
('Graduation', 'BCA'),
('Graduation', 'B.Tech.'),
('Graduation', 'B.E.'),
('Graduation', 'BFA'),
('Graduation', 'B.Music'),
('Graduation', 'B.P.Ed.'),
('Graduation', 'B.Lib.I.Sc.'),
-- Post Graduation
('Post Graduation', 'M.A.'),
('Post Graduation', 'M.Sc.'),
('Post Graduation', 'M.Com.'),
('Post Graduation', 'MBA'),
('Post Graduation', 'MCA'),
('Post Graduation', 'M.Tech.'),
('Post Graduation', 'M.E.'),
('Post Graduation', 'MFA'),
('Post Graduation', 'M.Music'),
('Post Graduation', 'M.P.Ed.'),
('Post Graduation', 'M.Lib.I.Sc.'),
-- Teacher Education
('Teacher Education', 'NTT'),
('Teacher Education', 'ECCEd'),
('Teacher Education', 'JBT'),
('Teacher Education', 'D.Ed.'),
('Teacher Education', 'D.El.Ed.'),
('Teacher Education', 'B.El.Ed.'),
('Teacher Education', 'B.Ed.'),
('Teacher Education', 'Integrated B.A. B.Ed.'),
('Teacher Education', 'Integrated B.Sc. B.Ed.'),
('Teacher Education', 'Integrated B.Com. B.Ed.'),
('Teacher Education', 'M.Ed.'),
-- Eligibility Tests
('Eligibility Test', 'CTET'),
('Eligibility Test', 'State TET'),
('Eligibility Test', 'HTET'),
('Eligibility Test', 'UPTET'),
('Eligibility Test', 'REET'),
('Eligibility Test', 'KTET'),
('Eligibility Test', 'APTET'),
('Eligibility Test', 'TS TET'),
('Eligibility Test', 'MPTET'),
('Eligibility Test', 'BTET'),
('Eligibility Test', 'OTET'),
('Eligibility Test', 'JTET'),
('Eligibility Test', 'CGTET'),
('Eligibility Test', 'TNTET'),
('Eligibility Test', 'MAHA TET'),
('Eligibility Test', 'Assam TET'),
-- Higher Education
('Higher Education', 'NET'),
('Higher Education', 'Ph.D.'),
-- Computer & Vocational
('Computer & Vocational', 'PGDCA'),
('Computer & Vocational', 'Diploma in Computer Applications');

-- ------------------------------------------------------------
-- 4. CLASSES
-- ------------------------------------------------------------
INSERT INTO classes (name) VALUES
('Class 1–5'),
('Class 6–8'),
('Class 9–10'),
('Class 11–12 Science'),
('Class 11–12 Commerce'),
('Class 11–12 Humanities'),
-- Competitive Exam Categories
('JEE'),
('NEET'),
('CUET'),
('Foundation'),
('Olympiads');

-- ------------------------------------------------------------
-- 5. SUBJECTS
-- ------------------------------------------------------------
INSERT INTO subjects (name) VALUES
-- Languages
('English'),
('Hindi'),
('Sanskrit'),
('Urdu'),
('Punjabi'),
('French'),
('German'),
-- Primary & Middle School
('Environmental Studies'),
('Science'),
('Social Science'),
-- Mathematics
('Mathematics'),
-- Science Stream
('Physics'),
('Chemistry'),
('Biology'),
('Computer Science'),
('Information Technology'),
('Artificial Intelligence'),
('Data Science'),
('Biotechnology'),
('Electronics'),
-- Commerce
('Accountancy'),
('Business Studies'),
('Economics'),
('Entrepreneurship'),
-- Humanities
('History'),
('Geography'),
('Political Science'),
('Psychology'),
('Sociology'),
('Philosophy'),
('Legal Studies'),
-- Arts & Co-curricular
('Fine Arts'),
('Drawing'),
('Painting'),
('Music'),
('Dance'),
('Theatre'),
('Physical Education'),
('Yoga'),
('Home Science'),
-- Vocational
('Multimedia & Web Technology'),
('Web Development'),
('Programming'),
('Agriculture'),
-- Competitive Exams
('Quantitative Aptitude'),
('Reasoning'),
('Logical Reasoning'),
('Verbal Ability'),
('Mental Ability'),
('General Awareness'),
('Current Affairs'),
('General Test'),
-- Soft Skills
('Communication Skills'),
('Spoken English'),
('Interview Preparation');

-- ------------------------------------------------------------
-- 6. CLASS-SUBJECT MAPPING
-- ------------------------------------------------------------
-- Initial mappings only. After deployment these are admin-managed through the API
-- (API 4.5: list / add / remove) - do not re-run this file to change a mapping, and
-- do not hand-edit the table. The composite primary key blocks duplicates.
INSERT INTO class_subjects (class_id, subject_id)
SELECT c.id, s.id
FROM classes c
JOIN subjects s
ON s.name IN (
    'English',
    'Hindi',
    'Mathematics',
    'Environmental Studies',
    'Computer Science',
    'Physical Education',
    'Music',
    'Dance',
    'Drawing',
    'Yoga'
)
WHERE c.name = 'Class 1–5';

INSERT INTO class_subjects (class_id, subject_id)
SELECT c.id, s.id
FROM classes c
JOIN subjects s
ON s.name IN (
    'English',
    'Hindi',
    'Sanskrit',
    'Urdu',
    'Punjabi',
    'French',
    'German',
    'Mathematics',
    'Science',
    'Social Science',
    'Computer Science',
    'Information Technology',
    'Artificial Intelligence',
    'Physical Education',
    'Yoga',
    'Music',
    'Dance',
    'Drawing',
    'Fine Arts'
)
WHERE c.name = 'Class 6–8';

INSERT INTO class_subjects (class_id, subject_id)
SELECT c.id, s.id
FROM classes c
JOIN subjects s
ON s.name IN (
    'English',
    'Hindi',
    'Sanskrit',
    'Urdu',
    'Punjabi',
    'French',
    'German',
    'Mathematics',
    'Science',
    'Social Science',
    'Computer Science',
    'Information Technology',
    'Artificial Intelligence',
    'Data Science',
    'Physical Education',
    'Yoga',
    'Home Science',
    'Fine Arts',
    'Drawing',
    'Painting',
    'Music',
    'Dance',
    'Theatre'
)
WHERE c.name = 'Class 9–10';

INSERT INTO class_subjects (class_id, subject_id)
SELECT c.id, s.id
FROM classes c
JOIN subjects s
ON s.name IN (
    'English',
    'Physics',
    'Chemistry',
    'Biology',
    'Mathematics',
    'Computer Science',
    'Information Technology',
    'Artificial Intelligence',
    'Data Science',
    'Biotechnology',
    'Electronics',
    'Physical Education',
    'Yoga',
    'Psychology',
    'Economics',
    'Fine Arts',
    'Music',
    'Dance'
)
WHERE c.name = 'Class 11–12 Science';

INSERT INTO class_subjects (class_id, subject_id)
SELECT c.id, s.id
FROM classes c
JOIN subjects s
ON s.name IN (
    'English',
    'Accountancy',
    'Business Studies',
    'Economics',
    'Mathematics',
    'Computer Science',
    'Information Technology',
    'Artificial Intelligence',
    'Data Science',
    'Entrepreneurship',
    'Legal Studies',
    'Psychology',
    'Physical Education',
    'Yoga',
    'Fine Arts',
    'Music',
    'Dance'
)
WHERE c.name = 'Class 11–12 Commerce';

INSERT INTO class_subjects (class_id, subject_id)
SELECT c.id, s.id
FROM classes c
JOIN subjects s
ON s.name IN (
    'English',
    'History',
    'Geography',
    'Political Science',
    'Psychology',
    'Sociology',
    'Economics',
    'Philosophy',
    'Legal Studies',
    'Mathematics',
    'Computer Science',
    'Information Technology',
    'Artificial Intelligence',
    'Data Science',
    'Fine Arts',
    'Music',
    'Dance',
    'Physical Education',
    'Yoga'
)
WHERE c.name = 'Class 11–12 Humanities';

INSERT INTO class_subjects (class_id, subject_id)
SELECT c.id, s.id
FROM classes c
JOIN subjects s
ON s.name IN (
    'Physics',
    'Chemistry',
    'Mathematics'
)
WHERE c.name = 'JEE';

INSERT INTO class_subjects (class_id, subject_id)
SELECT c.id, s.id
FROM classes c
JOIN subjects s
ON s.name IN (
    'Physics',
    'Chemistry',
    'Biology'
)
WHERE c.name = 'NEET';

INSERT INTO class_subjects (class_id, subject_id)
SELECT c.id, s.id
FROM classes c
JOIN subjects s
ON s.name IN (
    'English',
    'General Test',
    'Physics',
    'Chemistry',
    'Biology',
    'Mathematics',
    'Accountancy',
    'Business Studies',
    'Economics',
    'History',
    'Geography',
    'Political Science',
    'Psychology',
    'Sociology',
    'Computer Science',
    'Information Technology',
    'Artificial Intelligence',
    'Data Science',
    'Legal Studies',
    'Entrepreneurship'
)
WHERE c.name = 'CUET';

INSERT INTO class_subjects (class_id, subject_id)
SELECT c.id, s.id
FROM classes c
JOIN subjects s
ON s.name IN (
    'Mathematics',
    'Science',
    'English',
    'Quantitative Aptitude',
    'Reasoning',
    'Logical Reasoning',
    'Mental Ability',
    'General Awareness'
)
WHERE c.name = 'Foundation';

INSERT INTO class_subjects (class_id, subject_id)
SELECT c.id, s.id
FROM classes c
JOIN subjects s
ON s.name IN (
    'Mathematics',
    'Science',
    'English',
    'Computer Science',
    'Quantitative Aptitude',
    'Reasoning',
    'Logical Reasoning',
    'Mental Ability',
    'General Awareness'
)
WHERE c.name = 'Olympiads';

-- ------------------------------------------------------------
-- 7. PUBLISHED COMMISSION TERMS (v6)
-- ------------------------------------------------------------
-- platform_settings holds the SINGLE currently published commission terms version
-- (schema section 11.7). Without this row there is no current terms_version, so
-- GET /v1/me/teacher/agreement/current cannot render the agreement and no teacher can
-- accept it - which means no request can be sent (409 AGREEMENT_REQUIRED).
--
-- commission_rate_applicable is the rate QUOTED to every teacher who accepts this
-- version, and it must sit inside the band the terms promise. It is NOT a fallback:
-- whatever a teacher accepts is stored on their acceptance and is the only rate their
-- commission may use. Seeded at 40% as the opening commercial position - change it by
-- publishing a new version through POST /v1/admin/agreement/terms, never by editing this
-- row, so the change is auditable.
--
-- published_by is left NULL: this row is installed by migration, not by a person. Every
-- later publish names the admin who did it.
INSERT INTO platform_settings (
    id, terms_version, commission_rate_min, commission_rate_max,
    commission_rate_applicable, min_commission, terms_text
) VALUES (
    1,
    'v1',
    30,
    50,
    40,
    6000,
    'RBMTutorHire placement commission

RBMTutorHire introduces you to a school and supports you until you join. If you accept the
placement and join, a placement commission is charged.

1. WHO PAYS. The commission is payable by YOU, the teacher. The school is never charged and
   pays no fee to RBMTutorHire for the placement.

2. HOW MUCH. The placement commission is applicable at a rate between 30% and 50% of your
   first salary. Your applicable rate for this placement is 40%. This is the rate that will be
   applied to your commission - it is not an estimate and it is not subject to change after you
   accept.

3. WHAT "FIRST SALARY" MEANS. The commission is calculated on your documented first-month
   gross salary, as recorded by the school at the point you join.

4. MINIMUM. The commission is a minimum of INR 6,000 even where the calculation above is
   lower.

5. WHEN IT BECOMES PAYABLE. The commission becomes payable only when BOTH of the following are
   true: you have received your first salary from the school, and 30 days have passed since you
   joined and you are still active in that role. Joining alone does not create anything payable.

6. HOW YOU PAY. We raise an invoice to you once the commission becomes payable, and payment is
   due by the date shown on that invoice. We will remind you before and after the due date.

7. NO HIDDEN CHARGES. There is no separate placement fee, no re-sourcing fee, and no charge for
   a replacement teacher. The commission above is the whole amount owed.

8. IF YOU LEAVE EARLY. If you leave before receiving your first salary, no commission is owed and
   no invoice is raised. Leaving within 30 days of joining is recorded against your profile as a
   conduct issue under our three-strike policy, independently of any money owed.

9. QUESTIONS. Contact support before you accept if anything here is unclear. Once you accept,
   this exact text, this version number and your rate are stored as a record of what you agreed to.'
);

-- Pipeline notes/history notification templates.
INSERT INTO notification_templates ("key", channel, subject, body, provider, approval_status) VALUES
  ('teacher_selected', 'email', 'Your application was selected',
   'Hello {{teacher_name}}, your application for {{subject_name}} (Class {{class_name}}) has been selected by the school for the next step. Open your requests: {{url}}', 'resend', 'not_required'),
  ('teacher_selected', 'in_app', NULL,
   'Your application for {{subject_name}} (Class {{class_name}}) has been selected by the school for the next step. Open your requests: {{url}}', 'internal', 'not_required'),
  ('admin_interview_no_show', 'email', 'Interview no-show reported',
   '{{teacher_name}} did not attend the interview for {{subject_name}} (Class {{class_name}}) at {{school_name}}. Strike count: {{strike_count}}/3. View requests: {{url}}', 'resend', 'not_required'),
  ('admin_interview_no_show', 'in_app', NULL,
   '{{teacher_name}} did not attend the interview for {{subject_name}} (Class {{class_name}}) at {{school_name}}. Strike count: {{strike_count}}/3. View requests: {{url}}', 'internal', 'not_required')
ON CONFLICT ("key", "channel") DO NOTHING;

-- ------------------------------------------------------------
-- 8. REQUIREMENT MASTER OPTIONS
-- ------------------------------------------------------------
INSERT INTO hiring_types (name, display_order) VALUES
  ('Full time', 10),
  ('Part time', 20),
  ('Contract', 30),
  ('Visiting', 40)
ON CONFLICT (name) DO NOTHING;

INSERT INTO experience_levels (name, min_months, display_order) VALUES
  ('Fresher (less than 1 year)', 0, 10),
  ('1–2 years', 12, 20),
  ('2–3 years', 24, 30),
  ('3–4 years', 36, 40),
  ('4–5 years', 48, 50),
  ('5+ years', 60, 60)
ON CONFLICT (name) DO NOTHING;
