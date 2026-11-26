-- CreateEnum
CREATE TYPE "user_status" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "vendor_status" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'INACTIVE');

-- CreateEnum
CREATE TYPE "vendor_member_status" AS ENUM ('INVITED', 'ACTIVE', 'SUSPENDED', 'REMOVED');

-- CreateEnum
CREATE TYPE "auth_token_type" AS ENUM ('EMAIL_VERIFICATION', 'PASSWORD_RESET');

-- CreateEnum
CREATE TYPE "session_revocation_reason" AS ENUM ('LOGOUT', 'LOGOUT_ALL', 'PASSWORD_CHANGED', 'PASSWORD_RESET', 'TOKEN_REUSE', 'ACCOUNT_DEACTIVATED', 'ADMIN_ACTION');

-- CreateEnum
CREATE TYPE "security_event_type" AS ENUM ('REFRESH_TOKEN_REUSE', 'OWNERSHIP_TRANSFERRED', 'OWNERSHIP_GRANTED', 'OWNERSHIP_REVOKED', 'USER_SUSPENDED', 'USER_REACTIVATED', 'VENDOR_ROLE_CHANGED', 'VENDOR_ROLE_PERMISSIONS_CHANGED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) COLLATE "C" NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(32),
    "avatar_url" VARCHAR(2048),
    "status" "user_status" NOT NULL DEFAULT 'ACTIVE',
    "email_verified_at" TIMESTAMPTZ(3),
    "deactivated_at" TIMESTAMPTZ(3),
    "suspended_at" TIMESTAMPTZ(3),
    "password_changed_at" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "absolute_expires_at" TIMESTAMPTZ(3) NOT NULL,
    "last_active_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_reason" "session_revocation_reason",
    "ip_address" INET,
    "user_agent" VARCHAR(512),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_tokens" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "replaced_by_token_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "session_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "auth_token_type" NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendors" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "legal_name" VARCHAR(200),
    "email" VARCHAR(320) COLLATE "C",
    "phone" VARCHAR(32),
    "description" VARCHAR(4000),
    "logo_url" VARCHAR(2048),
    "status" "vendor_status" NOT NULL DEFAULT 'PENDING',
    "verified_at" TIMESTAMPTZ(3),
    "suspended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_members" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "vendor_member_status" NOT NULL DEFAULT 'INVITED',
    "job_title" VARCHAR(120),
    "invited_by_user_id" UUID,
    "joined_at" TIMESTAMPTZ(3),
    "suspended_at" TIMESTAMPTZ(3),
    "removed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vendor_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_invitations" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "vendor_member_id" UUID NOT NULL,
    "invited_by_user_id" UUID,
    "invitee_email" VARCHAR(320) COLLATE "C" NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contractor_profiles" (
    "id" UUID NOT NULL,
    "vendor_member_id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "company_name" VARCHAR(200),
    "tax_id" VARCHAR(64),
    "license_number" VARCHAR(64),
    "specialization" VARCHAR(160),
    "years_of_experience" INTEGER,
    "bio" VARCHAR(2000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contractor_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_roles" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "key" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_owner" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vendor_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_permissions" (
    "id" UUID NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    "description" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_role_permissions" (
    "vendor_id" UUID NOT NULL,
    "vendor_role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "vendor_role_permissions_pkey" PRIMARY KEY ("vendor_role_id","permission_id")
);

-- CreateTable
CREATE TABLE "vendor_member_roles" (
    "vendor_id" UUID NOT NULL,
    "vendor_member_id" UUID NOT NULL,
    "vendor_role_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assigned_by_user_id" UUID,

    CONSTRAINT "vendor_member_roles_pkey" PRIMARY KEY ("vendor_member_id","vendor_role_id")
);

-- CreateTable
CREATE TABLE "platform_roles" (
    "id" UUID NOT NULL,
    "key" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "is_system" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "platform_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_permissions" (
    "id" UUID NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    "description" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_role_permissions" (
    "platform_role_id" UUID NOT NULL,
    "platform_permission_id" UUID NOT NULL,

    CONSTRAINT "platform_role_permissions_pkey" PRIMARY KEY ("platform_role_id","platform_permission_id")
);

-- CreateTable
CREATE TABLE "user_platform_roles" (
    "user_id" UUID NOT NULL,
    "platform_role_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assigned_by_user_id" UUID,

    CONSTRAINT "user_platform_roles_pkey" PRIMARY KEY ("user_id","platform_role_id")
);

-- CreateTable
CREATE TABLE "security_events" (
    "id" UUID NOT NULL,
    "type" "security_event_type" NOT NULL,
    "actor_user_id" UUID,
    "subject_user_id" UUID,
    "session_id" UUID,
    "vendor_id" UUID,
    "ip_address" INET,
    "user_agent" VARCHAR(512),
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE INDEX "users_status_idx" ON "users"("status");

-- CreateIndex
CREATE INDEX "sessions_user_id_revoked_at_idx" ON "sessions"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");

-- CreateIndex
CREATE INDEX "sessions_absolute_expires_at_idx" ON "sessions"("absolute_expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "session_tokens_token_hash_key" ON "session_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "session_tokens_session_id_created_at_idx" ON "session_tokens"("session_id", "created_at");

-- CreateIndex
CREATE INDEX "session_tokens_session_id_expires_at_idx" ON "session_tokens"("session_id", "expires_at");

-- CreateIndex
CREATE INDEX "session_tokens_expires_at_idx" ON "session_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "session_tokens_id_session_id_key" ON "session_tokens"("id", "session_id");

-- CreateIndex
CREATE UNIQUE INDEX "session_tokens_replaced_by_token_id_session_id_key" ON "session_tokens"("replaced_by_token_id", "session_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_tokens_token_hash_key" ON "auth_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "auth_tokens_user_id_type_idx" ON "auth_tokens"("user_id", "type");

-- CreateIndex
CREATE INDEX "auth_tokens_expires_at_idx" ON "auth_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "vendors_slug_key" ON "vendors"("slug");

-- CreateIndex
CREATE INDEX "vendors_status_idx" ON "vendors"("status");

-- CreateIndex
CREATE INDEX "vendor_members_user_id_status_idx" ON "vendor_members"("user_id", "status");

-- CreateIndex
CREATE INDEX "vendor_members_vendor_id_status_idx" ON "vendor_members"("vendor_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_members_vendor_id_user_id_key" ON "vendor_members"("vendor_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_members_id_vendor_id_key" ON "vendor_members"("id", "vendor_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_invitations_token_hash_key" ON "vendor_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "vendor_invitations_vendor_id_idx" ON "vendor_invitations"("vendor_id");

-- CreateIndex
CREATE INDEX "vendor_invitations_vendor_member_id_idx" ON "vendor_invitations"("vendor_member_id");

-- CreateIndex
CREATE INDEX "vendor_invitations_expires_at_idx" ON "vendor_invitations"("expires_at");

-- CreateIndex
CREATE INDEX "contractor_profiles_vendor_id_idx" ON "contractor_profiles"("vendor_id");

-- CreateIndex
CREATE UNIQUE INDEX "contractor_profiles_vendor_member_id_vendor_id_key" ON "contractor_profiles"("vendor_member_id", "vendor_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_roles_vendor_id_key_key" ON "vendor_roles"("vendor_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_roles_id_vendor_id_key" ON "vendor_roles"("id", "vendor_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_permissions_key_key" ON "vendor_permissions"("key");

-- CreateIndex
CREATE INDEX "vendor_role_permissions_vendor_id_idx" ON "vendor_role_permissions"("vendor_id");

-- CreateIndex
CREATE INDEX "vendor_role_permissions_permission_id_idx" ON "vendor_role_permissions"("permission_id");

-- CreateIndex
CREATE INDEX "vendor_member_roles_vendor_id_idx" ON "vendor_member_roles"("vendor_id");

-- CreateIndex
CREATE INDEX "vendor_member_roles_vendor_role_id_idx" ON "vendor_member_roles"("vendor_role_id");

-- CreateIndex
CREATE UNIQUE INDEX "platform_roles_key_key" ON "platform_roles"("key");

-- CreateIndex
CREATE UNIQUE INDEX "platform_permissions_key_key" ON "platform_permissions"("key");

-- CreateIndex
CREATE INDEX "platform_role_permissions_platform_permission_id_idx" ON "platform_role_permissions"("platform_permission_id");

-- CreateIndex
CREATE INDEX "user_platform_roles_platform_role_id_idx" ON "user_platform_roles"("platform_role_id");

-- CreateIndex
CREATE INDEX "security_events_created_at_idx" ON "security_events"("created_at");

-- CreateIndex
CREATE INDEX "security_events_type_created_at_idx" ON "security_events"("type", "created_at");

-- CreateIndex
CREATE INDEX "security_events_actor_user_id_created_at_idx" ON "security_events"("actor_user_id", "created_at");

-- CreateIndex
CREATE INDEX "security_events_subject_user_id_created_at_idx" ON "security_events"("subject_user_id", "created_at");

-- CreateIndex
CREATE INDEX "security_events_vendor_id_created_at_idx" ON "security_events"("vendor_id", "created_at");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_tokens" ADD CONSTRAINT "session_tokens_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_tokens" ADD CONSTRAINT "session_tokens_replaced_by_token_id_session_id_fkey" FOREIGN KEY ("replaced_by_token_id", "session_id") REFERENCES "session_tokens"("id", "session_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "auth_tokens" ADD CONSTRAINT "auth_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_members" ADD CONSTRAINT "vendor_members_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_members" ADD CONSTRAINT "vendor_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_members" ADD CONSTRAINT "vendor_members_invited_by_user_id_fkey" FOREIGN KEY ("invited_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_invitations" ADD CONSTRAINT "vendor_invitations_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_invitations" ADD CONSTRAINT "vendor_invitations_vendor_member_id_vendor_id_fkey" FOREIGN KEY ("vendor_member_id", "vendor_id") REFERENCES "vendor_members"("id", "vendor_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_invitations" ADD CONSTRAINT "vendor_invitations_invited_by_user_id_fkey" FOREIGN KEY ("invited_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contractor_profiles" ADD CONSTRAINT "contractor_profiles_vendor_member_id_vendor_id_fkey" FOREIGN KEY ("vendor_member_id", "vendor_id") REFERENCES "vendor_members"("id", "vendor_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contractor_profiles" ADD CONSTRAINT "contractor_profiles_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_roles" ADD CONSTRAINT "vendor_roles_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_role_permissions" ADD CONSTRAINT "vendor_role_permissions_vendor_role_id_vendor_id_fkey" FOREIGN KEY ("vendor_role_id", "vendor_id") REFERENCES "vendor_roles"("id", "vendor_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_role_permissions" ADD CONSTRAINT "vendor_role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "vendor_permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_member_roles" ADD CONSTRAINT "vendor_member_roles_vendor_member_id_vendor_id_fkey" FOREIGN KEY ("vendor_member_id", "vendor_id") REFERENCES "vendor_members"("id", "vendor_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_member_roles" ADD CONSTRAINT "vendor_member_roles_vendor_role_id_vendor_id_fkey" FOREIGN KEY ("vendor_role_id", "vendor_id") REFERENCES "vendor_roles"("id", "vendor_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_member_roles" ADD CONSTRAINT "vendor_member_roles_assigned_by_user_id_fkey" FOREIGN KEY ("assigned_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_role_permissions" ADD CONSTRAINT "platform_role_permissions_platform_role_id_fkey" FOREIGN KEY ("platform_role_id") REFERENCES "platform_roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_role_permissions" ADD CONSTRAINT "platform_role_permissions_platform_permission_id_fkey" FOREIGN KEY ("platform_permission_id") REFERENCES "platform_permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_platform_roles" ADD CONSTRAINT "user_platform_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_platform_roles" ADD CONSTRAINT "user_platform_roles_platform_role_id_fkey" FOREIGN KEY ("platform_role_id") REFERENCES "platform_roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_platform_roles" ADD CONSTRAINT "user_platform_roles_assigned_by_user_id_fkey" FOREIGN KEY ("assigned_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_subject_user_id_fkey" FOREIGN KEY ("subject_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Raw-SQL objects required by revision 10.10 (§18.1 step 5). These are added
-- to the unapplied migration before deploy and are owned by this migration.

-- Partial unique indexes (Prisma @@index cannot express a WHERE predicate).
CREATE UNIQUE INDEX vendor_roles_one_owner_per_vendor
  ON vendor_roles (vendor_id) WHERE is_owner;

CREATE UNIQUE INDEX vendor_invitations_one_active_per_member
  ON vendor_invitations (vendor_member_id)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;

-- Retention index for revoked, unconsumed invitations (§6.7, F8).
CREATE INDEX vendor_invitations_prune_revoked_idx
  ON vendor_invitations (revoked_at)
  WHERE consumed_at IS NULL AND revoked_at IS NOT NULL;

-- Permission key namespaces.
ALTER TABLE vendor_permissions
  ADD CONSTRAINT vendor_permissions_key_prefix
    CHECK (key LIKE 'vendor.%');

ALTER TABLE platform_permissions
  ADD CONSTRAINT platform_permissions_key_prefix
    CHECK (key LIKE 'platform.%');

-- Canonical, ASCII and shape CHECKs. The affected columns are created with
-- COLLATE "C" above; the explicit translate() mapping is required and lower()
-- is never used (§4.2, F6, D5).
ALTER TABLE users
  ADD CONSTRAINT users_email_canonical
    CHECK (email = translate(
      email,
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
      'abcdefghijklmnopqrstuvwxyz')),
  ADD CONSTRAINT users_email_ascii
    CHECK (email ~ '^[\x21-\x7E]+$'),
  ADD CONSTRAINT users_email_shape
    CHECK (
      octet_length(email) <= 254
      AND email LIKE '%@%'
      AND email NOT LIKE '%@%@%'
      AND octet_length(split_part(email, '@', 1)) <= 64
      AND split_part(email, '@', 1) ~ '^[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+)*$'
      AND octet_length(split_part(email, '@', 2)) <= 255
      AND split_part(email, '@', 2) ~ '^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
    );

ALTER TABLE vendors
  ADD CONSTRAINT vendors_email_canonical
    CHECK (email IS NULL OR email = translate(
      email,
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
      'abcdefghijklmnopqrstuvwxyz')),
  ADD CONSTRAINT vendors_email_ascii
    CHECK (email IS NULL OR email ~ '^[\x21-\x7E]+$'),
  ADD CONSTRAINT vendors_email_shape
    CHECK (
      email IS NULL OR (
        octet_length(email) <= 254
        AND email LIKE '%@%'
        AND email NOT LIKE '%@%@%'
        AND octet_length(split_part(email, '@', 1)) <= 64
        AND split_part(email, '@', 1) ~ '^[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+)*$'
        AND octet_length(split_part(email, '@', 2)) <= 255
        AND split_part(email, '@', 2) ~ '^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
      )
    );

ALTER TABLE vendor_invitations
  ADD CONSTRAINT vendor_invitations_email_canonical
    CHECK (invitee_email = translate(
      invitee_email,
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
      'abcdefghijklmnopqrstuvwxyz')),
  ADD CONSTRAINT vendor_invitations_email_ascii
    CHECK (invitee_email ~ '^[\x21-\x7E]+$'),
  ADD CONSTRAINT vendor_invitations_email_shape
    CHECK (
      octet_length(invitee_email) <= 254
      AND invitee_email LIKE '%@%'
      AND invitee_email NOT LIKE '%@%@%'
      AND octet_length(split_part(invitee_email, '@', 1)) <= 64
      AND split_part(invitee_email, '@', 1) ~ '^[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&''*+/=?^_`{|}~-]+)*$'
      AND octet_length(split_part(invitee_email, '@', 2)) <= 255
      AND split_part(invitee_email, '@', 2) ~ '^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
    );

-- Status/timestamp consistency (§6.1, F7).
ALTER TABLE users
  ADD CONSTRAINT users_status_timestamps
    CHECK (
      (status = 'ACTIVE' AND deactivated_at IS NULL AND suspended_at IS NULL)
      OR (status = 'INACTIVE' AND deactivated_at IS NOT NULL AND suspended_at IS NULL)
      OR (status = 'SUSPENDED' AND suspended_at IS NOT NULL)
    );

-- Host-only inet addresses (§6.2, §6.17, F5).
ALTER TABLE sessions
  ADD CONSTRAINT sessions_ip_address_host
    CHECK (ip_address IS NULL OR masklen(ip_address) = CASE family(ip_address) WHEN 4 THEN 32 ELSE 128 END);

ALTER TABLE security_events
  ADD CONSTRAINT security_events_ip_address_host
    CHECK (ip_address IS NULL OR masklen(ip_address) = CASE family(ip_address) WHEN 4 THEN 32 ELSE 128 END);

-- Bounded contractor experience.
ALTER TABLE contractor_profiles
  ADD CONSTRAINT contractor_profiles_years_of_experience
    CHECK (years_of_experience IS NULL OR years_of_experience BETWEEN 0 AND 80);

-- The idle deadline can never exceed the absolute session cap.
ALTER TABLE sessions
  ADD CONSTRAINT sessions_expiry_window
    CHECK (expires_at <= absolute_expires_at);

-- A consumed token records its replacement; an unconsumed token never does.
ALTER TABLE session_tokens
  ADD CONSTRAINT session_tokens_chain_consistency
    CHECK ((consumed_at IS NULL) = (replaced_by_token_id IS NULL));

-- Externally managed rate-limit counters. Prisma Migrate emits no DDL for this
-- table; the raw DDL below is canonical (§6.18, F3, M2).
CREATE TABLE rate_limit_counters (
  bucket_key        text                   PRIMARY KEY,
  window_started_at timestamptz(3)         NOT NULL,
  window_expires_at timestamptz(3)         NOT NULL,
  counter           integer                NOT NULL DEFAULT 0 CHECK (counter >= 0)
);

CREATE INDEX rate_limit_counters_expires_at
  ON rate_limit_counters (window_expires_at);
