-- Add foreign key for the account that decided a password reset request
-- (approve / reject). Kept nullable: existing rows keep NULL decided_by_id.
-- ON DELETE SET NULL keeps the request history row intact if the decider account is removed.
ALTER TABLE "password_reset_requests"
  ADD CONSTRAINT "password_reset_requests_decided_by_id_fkey"
  FOREIGN KEY ("decided_by_id") REFERENCES "accounts"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
