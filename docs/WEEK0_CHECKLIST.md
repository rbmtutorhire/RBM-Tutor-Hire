# Week 0 Checklist - Simple Version

This is the "get ready before coding" list. Tick each box when it is done.

## 1. Decisions to make

- [x] **Teacher ban duration** - closed: ban is indefinite until unban; no duration setting (A13).
- [ ] **WhatsApp message approval** - submit message templates to WhatsApp early. Keep email as a backup.
- [ ] **Tax handling** - ask an accountant about GST and TDS. Until decided, treat an invoice as a normal bill, not a tax invoice.
- [ ] **Replacement commission** - if a teacher leaves and is replaced, should that create a second commission? Decide before building the money screens.
- [ ] **OTP privacy** - decide how to stop showing the OTP inside in-app messages. Do not launch with the code visible.
- [ ] **Joined candidate rejection** - can a school reject a candidate after they join? Recommended: no. Use "teacher left" instead.
- [ ] **Salary confirmation** - must "salary confirmed" be true before a commission can be confirmed?
- [ ] **Failed notifications** - agree there is no screen for this in Phase 1. Use logs and health checks instead.
- [ ] **Brand** - use the placeholder name, logo and colors for now, or supply real assets.

## 2. Accounts and access

- [ ] **AWS RDS PostgreSQL** - database and custom auth storage
- [ ] **AWS** - EC2 API/worker, private S3 bucket and RDS backups/PITR
- [ ] **Vercel** - website hosting
- [ ] **Resend** - all auth and transactional email; verify the sending domain
- [ ] **Meta WhatsApp** - business account, phone number and message templates
- [ ] **Sentry** - error tracking
- [ ] **Domain and DNS** - website address and DNS control
- [ ] **GitHub** - repository and deployment permissions

## 3. Things to prepare

- [ ] Business name and support email address
- [ ] Privacy policy and terms of use, reviewed by a lawyer
- [ ] Real logo and colors, or approval to use placeholders
- [ ] Test email account and test phone number
- [ ] Sample teachers, schools and requirements for testing
- [ ] A safe place to store passwords and keys (SSM/Secrets Manager)
- [ ] `AUTH_JWT_SECRET`, refresh-cookie settings and web-origin allowlist values
- [ ] First-admin bootstrap email and an operator to run `pnpm auth:bootstrap-admin` once

## 4. Money rules

- [ ] Commission rate confirmed
- [ ] Minimum commission amount confirmed
- [ ] Who records the first salary
- [ ] Who verifies that payment was received
- [ ] Invoice number format confirmed

## 5. People and owners

- [ ] Owner for each decision above
- [ ] Accountant or CA for tax questions
- [ ] Person responsible for WhatsApp templates
- [ ] Person responsible for domain and DNS
- [ ] Person responsible for legal review

## 6. Done when

- [ ] All decisions are written down
- [ ] All accounts exist
- [ ] Access is shared safely, not in chat or email
- [ ] No blocker remains for Week 1

## What happens next

Once this list is done, we create the empty project structure and start with custom registration, email verification and login.

Do not use real customer data until the security and privacy checks are complete.
