import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

const userId = process.argv[2] ?? process.env.BUILDORA_PROVISION_USER_ID;
if (!userId) {
  console.error('Usage: tsx scripts/provision-platform-admin.ts <userId>');
  process.exit(1);
}

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL required');

const adapter = new PrismaPg({ connectionString, max: 1, connectionTimeoutMillis: 5000 });
const prisma = new PrismaClient({ adapter });

async function main() {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, status: true, emailVerifiedAt: true } });
  if (!user) throw new Error('User not found.');
  if (user.status !== 'ACTIVE') throw new Error('User must be ACTIVE.');
  if (!user.emailVerifiedAt) throw new Error('User email must be verified.');

  const role = await prisma.platformRole.upsert({
    where: { key: 'PLATFORM_ADMIN' },
    create: { key: 'PLATFORM_ADMIN', name: 'Platform Administrator', description: 'Platform admin view and manage permissions.', isSystem: true },
    update: { name: 'Platform Administrator', isSystem: true },
  });

  for (const key of ['platform.admin.view', 'platform.admin.manage']) {
    const permission = await prisma.platformPermission.upsert({
      where: { key },
      create: { key, description: `Granted by provisioning script.` },
      update: {},
    });
    await prisma.platformRolePermission.upsert({
      where: { platformRoleId_platformPermissionId: { platformRoleId: role.id, platformPermissionId: permission.id } },
      create: { platformRoleId: role.id, platformPermissionId: permission.id },
      update: {},
    });
  }

  await prisma.userPlatformRole.upsert({
    where: { userId_platformRoleId: { userId, platformRoleId: role.id } },
    create: { userId, platformRoleId: role.id },
    update: {},
  });

  console.log(`Provisioned platform admin role for user ${userId}.`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());