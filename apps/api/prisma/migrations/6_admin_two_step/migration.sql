-- Phone-code sign-in for CMS admins (src/modules/auth/totp.ts). Off until an admin
-- turns it on: both columns are empty for every existing account.
-- 5 is taken by the website-versions work on feat/tracker-managed-admin.
ALTER TABLE "website_admin_users" ADD COLUMN "totp_secret" TEXT;
ALTER TABLE "website_admin_users" ADD COLUMN "totp_last_step" INTEGER NOT NULL DEFAULT 0;
