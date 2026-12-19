import 'dotenv/config';
import { normalizeEmail } from '../src/modules/auth/email-normalizer.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

const args = process.argv.slice(2);
let email: string | undefined;

for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--email' && i + 1 < args.length) {
    email = args[i + 1];
    break;
  }
}

if (!email) {
  console.error('Usage: tsx scripts/admin-bootstrap.ts --email=<user@example.com>');
  process.exit(1);
}

let normalizedEmail: string;
try {
  normalizedEmail = normalizeEmail(email);
} catch {
  console.error('Invalid email address.');
  process.exit(1);
}

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL or DIRECT_URL is required.');
  process.exit(1);
}

const adapter = new PrismaPg({ connectionString, max: 1, connectionTimeoutMillis: 5000 });
const prisma = new PrismaClient({ adapter });

async function main() {
  // 1. Locate the user by normalized email
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, email: true, status: true, emailVerifiedAt: true },
  });

  if (!user) {
    console.error(`No account found for email: ${normalizedEmail}`);
    process.exit(1);
  }

  if (user.status !== 'ACTIVE') {
    console.error(`Account ${user.email} is not ACTIVE (status: ${user.status}).`);
    process.exit(1);
  }

  if (!user.emailVerifiedAt) {
    console.error(`Account ${user.email} email is not verified.`);
    process.exit(1);
  }

  // 2. Verify SUPER_ADMIN role exists
  const superAdminRole = await prisma.platformRole.findUnique({
    where: { key: 'SUPER_ADMIN' },
    select: { id: true, key: true, name: true },
  });

  if (!superAdminRole) {
    console.error('SUPER_ADMIN platform role does not exist. Run prisma db seed first.');
    process.exit(1);
  }

  // 3. Ensure all required SUPER_ADMIN permissions are present
  const permissionKeys = [
    'platform.admin.view',
    'platform.admin.manage',
    'platform.catalog.manage',
    'platform.users.manage',
    'platform.vendors.manage',
    'platform.orders.manage',
    'platform.payments.manage',
    'platform.coupons.manage',
    'platform.security.manage',
  ];

  const permissions = await prisma.platformPermission.findMany({
    where: { key: { in: permissionKeys } },
    select: { id: true, key: true },
  });

  const missingKeys = permissionKeys.filter(
    (k) => !permissions.some((p) => p.key === k),
  );

  if (missingKeys.length > 0) {
    console.error(`Missing platform permissions: ${missingKeys.join(', ')}. Run prisma db seed first.`);
    process.exit(1);
  }

  // 4. Assign all permissions to SUPER_ADMIN role (idempotent, in case some are missing)
  for (const permission of permissions) {
    await prisma.platformRolePermission.upsert({
      where: {
        platformRoleId_platformPermissionId: {
          platformRoleId: superAdminRole.id,
          platformPermissionId: permission.id,
        },
      },
      create: {
        platformRoleId: superAdminRole.id,
        platformPermissionId: permission.id,
      },
      update: {},
    });
  }

  // 5. Assign SUPER_ADMIN role to the user (idempotent)
  const existingAssignment = await prisma.userPlatformRole.findUnique({
    where: { userId_platformRoleId: { userId: user.id, platformRoleId: superAdminRole.id } },
    select: { userId: true },
  });

  if (existingAssignment) {
    console.log(
      `User ${user.email} already has the SUPER_ADMIN role. No changes made.`,
    );
    await prisma.securityEvent.create({
      data: {
        type: 'OWNERSHIP_GRANTED',
        actorUserId: null,
        subjectUserId: user.id,
        metadata: { action: 'admin_bootstrap_idempotent_reassign', role: 'SUPER_ADMIN' },
      },
    });
    return;
  }

  // 6. Assign the role inside a transaction
  await prisma.$transaction(async (tx) => {
    await tx.userPlatformRole.create({
      data: {
        userId: user.id,
        platformRoleId: superAdminRole.id,
      },
    });

    await tx.securityEvent.create({
      data: {
        type: 'OWNERSHIP_GRANTED',
        actorUserId: null,
        subjectUserId: user.id,
        metadata: { action: 'admin_bootstrap', role: 'SUPER_ADMIN' },
      },
    });
  });

  console.log(
    `SUPER_ADMIN role assigned to ${user.email} (${user.id}).`,
  );
  console.log(
    'Log out and log back in to refresh the session with the new permissions.',
  );
}

main()
  .catch((e) => {
    console.error('Bootstrap failed:', e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
