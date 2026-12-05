import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

/**
 * Platform RBAC baseline seed (docs/architecture/identity-access-schema.md §19).
 *
 * Seeds only catalogs: the `SUPER_ADMIN` platform role, the
 * `platform.catalog.manage` platform permission, and the grant that joins them.
 * It creates no users, vendors, memberships, or role assignments, and it is
 * safe to run repeatedly: keyed catalogs upsert on `key` and the grant upserts
 * on its composite identity `(platformRoleId, platformPermissionId)`.
 */

const SUPER_ADMIN_ROLE = {
  key: 'SUPER_ADMIN',
  name: 'Super Administrator',
  description: 'Unrestricted platform administrator role.',
} as const;

const CATALOG_MANAGE_PERMISSION = {
  key: 'platform.catalog.manage',
  description: 'Manage platform role and permission catalogs.',
} as const;

/**
 * Seed writes are privileged provisioning DML, so they use the direct
 * (non-pooled) connection when one is configured.
 */
const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;

async function seed(): Promise<void> {
  if (!connectionString) {
    throw new Error('DIRECT_URL or DATABASE_URL must be set to run the platform RBAC seed.');
  }

  const adapter = new PrismaPg({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 5_000,
    application_name: 'buildora-seed',
  });
  const prisma = new PrismaClient({ adapter, log: ['warn', 'error'] });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const role = await tx.platformRole.upsert({
        where: { key: SUPER_ADMIN_ROLE.key },
        create: {
          key: SUPER_ADMIN_ROLE.key,
          name: SUPER_ADMIN_ROLE.name,
          description: SUPER_ADMIN_ROLE.description,
          isSystem: true,
        },
        update: {
          name: SUPER_ADMIN_ROLE.name,
          description: SUPER_ADMIN_ROLE.description,
          isSystem: true,
        },
        select: { id: true, key: true },
      });

      const permission = await tx.platformPermission.upsert({
        where: { key: CATALOG_MANAGE_PERMISSION.key },
        create: {
          key: CATALOG_MANAGE_PERMISSION.key,
          description: CATALOG_MANAGE_PERMISSION.description,
        },
        update: {
          description: CATALOG_MANAGE_PERMISSION.description,
        },
        select: { id: true, key: true },
      });

      const grant = await tx.platformRolePermission.upsert({
        where: {
          platformRoleId_platformPermissionId: {
            platformRoleId: role.id,
            platformPermissionId: permission.id,
          },
        },
        create: {
          platformRoleId: role.id,
          platformPermissionId: permission.id,
        },
        update: {},
        select: { platformRoleId: true, platformPermissionId: true },
      });

      return { role, permission, grant };
    });

    console.log(
      [
        'Platform RBAC seed complete:',
        `  role       ${result.role.key} (${result.role.id})`,
        `  permission ${result.permission.key} (${result.permission.id})`,
        `  grant      ${result.role.key} -> ${result.permission.key} (${result.grant.platformRoleId}, ${result.grant.platformPermissionId})`,
      ].join('\n'),
    );
  } finally {
    await prisma.$disconnect();
  }
}

try {
  await seed();
} catch (error) {
  console.error('Platform RBAC seed failed.');
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
