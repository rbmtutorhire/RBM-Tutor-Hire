ALTER TABLE "otp_logs" DROP CONSTRAINT IF EXISTS "otp_logs_kind_check";

ALTER TABLE "otp_logs"
  ADD CONSTRAINT "otp_logs_kind_check"
  CHECK ("kind" IN ('issued', 'verify_attempt', 'school_contact_phone'));
