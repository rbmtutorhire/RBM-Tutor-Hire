# School onboarding manual QA checklist

Use this checklist for the school onboarding refactor and the `updated_at` / unsaved-changes follow-ups.

## Environment

- [ ] `pnpm dev` runs the web app on `http://localhost:3001` and the API on `http://localhost:3000`.
- [ ] API `WEB_ORIGINS` includes `http://localhost:3001`.
- [ ] `AUTH_DEV_BYPASS=true` for local test accounts, or use a verified account.
- [ ] Database is seeded with states, districts, legal documents and notification templates.

## Accounts

- [ ] Register a fresh school account and confirm it lands on `/school`.
- [ ] Use one `onboarding_version = 2` school for the wizard checks.
- [ ] Use one `onboarding_version = 1` school for the legacy redirect checks.
- [ ] Use one approved `onboarding_version = 2` school for critical-edit re-review checks.
- [ ] Use one rejected school for correction/resubmit checks.

## v1 redirects

- [ ] Sign in as a v1 draft school.
- [ ] Open `/onboarding/school`; it redirects to `/school/profile`.
- [ ] Open `/onboarding/school/identity`; it redirects to `/school/profile`.
- [ ] Open `/onboarding/school?step=contact`; it redirects to `/school/profile`.
- [ ] The school dashboard shows `Open school profile`, not `Continue onboarding`.
- [ ] The app shell shows only the Profile onboarding link for a v1 draft.
- [ ] The v1 profile saves identity, location and contact and can submit without the v2 document step.
- [ ] A v1 submitted/approved/rejected school opens `/school/profile` or the status screen as specified, never the v2 wizard.

## v2 wizard entry and locking

- [ ] Open `/onboarding/school`; it redirects to the first incomplete required step.
- [ ] `identity` is reachable for a new draft.
- [ ] `location` is locked until identity is saved.
- [ ] `contact` is locked until location is saved.
- [ ] `documents` and `review` are locked until contact is complete.
- [ ] Opening a locked step URL directly redirects to `resumeStep` and shows the lock snackbar.
- [ ] The step list shows completed, current, reachable and locked states.
- [ ] The progress bar reports completed required sections out of three.
- [ ] A submitted v2 school opens the submitted/status screen instead of the wizard.
- [ ] A rejected v2 school opens the correction/status flow and can resubmit.

## Identity step

- [ ] School name is prefilled from registration.
- [ ] School name, school type and board are required.
- [ ] Empty name/type/board shows field-level errors.
- [ ] Website and established year are optional.
- [ ] Established year outside 1800-2100 shows a field error.
- [ ] `Save and continue` validates, saves, and moves to location.
- [ ] Save failure keeps the user on the step, shows a general error and preserves input.
- [ ] Submit cannot double-fire while saving.
- [ ] `Last saved` updates after a successful save.
- [ ] The approved-school warning about critical edits appears when applicable.

## Location step

- [ ] Address is required.
- [ ] Pincode is optional.
- [ ] State selection narrows the district list.
- [ ] Changing state clears the selected district.
- [ ] District is required before submission, even though location saves with address only.
- [ ] Back to identity is guarded when the form has unsaved changes.
- [ ] `Save and continue` moves to contact.
- [ ] Save failure preserves input and shows the error.

## Contact step

- [ ] Contact person, phone and email are required.
- [ ] Field-level errors appear for empty or invalid values.
- [ ] Phone and email verification controls are visible after saving.
- [ ] A v2 contact step stays incomplete until both phone and email are verified.
- [ ] Changing phone resets phone verification.
- [ ] Changing email resets email verification.
- [ ] The WhatsApp OTP and email verification flows work end to end.
- [ ] `Save and continue` moves to documents or review only when the step is complete.
- [ ] Save failure preserves input and shows the error.

## Documents step

- [ ] The step is optional and clearly labelled optional.
- [ ] Upload accepts only the allowed school document types and MIME types.
- [ ] Uploading a new document of an existing type replaces the current document.
- [ ] Preview opens a short-lived URL.
- [ ] Removing a document updates the list without deleting history.
- [ ] Changing documents on an approved v2 school shows the re-review warning.
- [ ] Empty document state explains that documents are optional.
- [ ] Upload/preview/remove errors are announced and recoverable.

## Review and submit

- [ ] Review shows identity, location, contact and document summaries.
- [ ] Incomplete required sections are called out.
- [ ] Submit is disabled until all required sections are complete.
- [ ] Submit opens a confirmation dialog with school/contact details.
- [ ] Cancel keeps the user on review.
- [ ] Confirm submits and moves to the submitted/status screen.
- [ ] Submit failure shows an error and does not navigate.
- [ ] A submitted school sees the pending/approved/rejected status correctly.
- [ ] Resubmit works after a rejected school corrects the profile.

## Last saved

- [ ] `Last saved` appears in the wizard progress card.
- [ ] It shows the server `updated_at` value, not a client timestamp.
- [ ] It updates after identity, location and contact saves.
- [ ] It shows `Not saved yet` only when `updated_at` is null.
- [ ] It remains stable across reloads.
- [ ] It does not cause a hydration warning.
- [ ] It is readable at 360 px and at 200% zoom.

## Unsaved-changes guard

- [ ] Change a field and click the logo; the discard dialog appears.
- [ ] Change a field and click a reachable step link; the dialog appears.
- [ ] Change a field and click Back; the dialog appears.
- [ ] Change a field and click Sign out; the dialog appears.
- [ ] `Keep editing` closes the dialog and preserves all input.
- [ ] `Discard and leave` performs the requested navigation.
- [ ] Save and exit saves first and does not show the discard dialog.
- [ ] Save and exit does not navigate if saving fails.
- [ ] Closing the browser tab or reloading with unsaved changes triggers the native warning.
- [ ] No dialog appears when the form is clean.
- [ ] The dialog is keyboard usable, traps focus, closes on Escape and restores focus.

## States

- [ ] Loading shows a labelled page loader.
- [ ] Missing school profile shows the contact-admin error.
- [ ] Network/API failure shows a recoverable error.
- [ ] Empty optional documents show an empty state.
- [ ] Disabled submit explains what is missing.
- [ ] Locked steps are visually and programmatically distinguishable.
- [ ] Permission-denied users do not see school onboarding.
- [ ] Blocked schools can still edit profile, contact and documents but cannot publish.
- [ ] Approved v2 critical edits reopen verification with a clear warning.

## Responsive and accessibility

- [ ] Check 360, 390, 768, 1024 and 1440 px.
- [ ] Check 200% zoom.
- [ ] No horizontal scroll at 360 px.
- [ ] Sticky actions do not cover fields or the on-screen keyboard.
- [ ] Touch targets are at least 44 x 44 px.
- [ ] Labels, hints and errors are associated with inputs.
- [ ] Focus order follows the visual order.
- [ ] Error and status messages are announced.
- [ ] Dialog focus is trapped and restored.
- [ ] Colour contrast meets the design system.

## Automated smoke test

Run:

```bash
pnpm exec playwright install chromium
pnpm test:e2e
```

Playwright runs the flow at 360, 390, 768, 1024 and 1440 px.

Covered by `apps/web/e2e/school-onboarding.spec.ts`:

- [ ] v1 schools redirect from every v2 wizard route to `/school/profile`.
- [ ] v2 identity step renders and shows `Last saved`.
- [ ] Identity save advances to location and keeps `Last saved`.
- [ ] Dirty internal links are blocked until confirmed.
- [ ] Dirty browser Back is blocked until confirmed.
- [ ] Clearing changes allows browser Back without a prompt.
- [ ] Discarding returns to the previous step.

## Results

| Date | Tester | Build | Result | Notes |
| --- | --- | --- | --- | --- |
| 2026-12-06 | Automated (local) | local | Pass | 10 Playwright tests across 360, 390, 768, 1024 and 1440 px; 70 API tests, including admin master-data CRUD, deactivation and mapping tests |
