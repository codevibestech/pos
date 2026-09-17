-- Auth tables are deliberately NOT under tenant RLS. Run after the generated
-- migration that creates them.
--
-- users, memberships, otp_challenges and refresh_tokens cannot carry the
-- standard business_id policy:
--   * a user exists before any business does
--   * one user belongs to several businesses
--   * the whole job of `memberships` is to be read ACROSS businesses, to answer
--     "which shops can this person open?"
--
-- They are reachable only through withSystem(), which is used by the auth
-- module and by business creation, and nowhere else. If a feature module ever
-- touches these, that is the bug.

---------------------------------------------------------------------------
-- Integrity the application cannot be trusted to maintain on its own
---------------------------------------------------------------------------

ALTER TABLE memberships
  ADD CONSTRAINT memberships_role_valid
  CHECK (role IN ('owner', 'manager', 'staff'));

-- A business must always have at least one owner, or it becomes unreachable.
-- Enforced in the app for now; a constraint would need a trigger over the whole
-- table and this is cheap to get right at the one place that revokes.

---------------------------------------------------------------------------
-- Housekeeping
---------------------------------------------------------------------------
-- Spent OTP challenges and dead refresh tokens accumulate forever otherwise.
-- Run from a nightly job; there is no reason to keep either after expiry.
--
--   DELETE FROM otp_challenges WHERE expires_at < now() - interval '1 day';
--   DELETE FROM refresh_tokens WHERE expires_at < now() - interval '30 days';

CREATE INDEX IF NOT EXISTS otp_challenges_expiry_idx ON otp_challenges (expires_at);
CREATE INDEX IF NOT EXISTS refresh_tokens_expiry_idx ON refresh_tokens (expires_at);
