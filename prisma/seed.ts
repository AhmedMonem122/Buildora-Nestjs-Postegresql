import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { seedDemo } from './seed-demo.js';

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL required');

const adapter = new PrismaPg({ connectionString, max: 1, connectionTimeoutMillis: 5000 });
const prisma = new PrismaClient({ adapter });

const PLATFORM_PERMISSION_KEYS: string[] = [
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

async function main() {
  // Create all platform permissions (idempotent)
  for (const key of PLATFORM_PERMISSION_KEYS) {
    await prisma.platformPermission.upsert({
      where: { key },
      create: {
        key,
        description: `Platform permission: ${key}`,
      },
      update: {},
    });
  }

  // Create SUPER_ADMIN platform role (idempotent)
  const superAdminRole = await prisma.platformRole.upsert({
    where: { key: 'SUPER_ADMIN' },
    create: {
      key: 'SUPER_ADMIN',
      name: 'Super Administrator',
      description: 'Highest platform-level administrative role with all platform permissions.',
      isSystem: true,
    },
    update: {
      name: 'Super Administrator',
      description: 'Highest platform-level administrative role with all platform permissions.',
      isSystem: true,
    },
  });

  // Assign all permissions to SUPER_ADMIN (idempotent)
  const permissions = await prisma.platformPermission.findMany({
    where: { key: { in: PLATFORM_PERMISSION_KEYS } },
    select: { id: true },
  });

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

  console.log(
    `Seeded ${permissions.length} platform permissions and SUPER_ADMIN role with all permissions assigned.`,
  );

  await seedDemo(prisma, superAdminRole.id);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
