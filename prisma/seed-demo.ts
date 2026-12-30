import { hash as argon2Hash, type Algorithm } from '@node-rs/argon2';
import type { PrismaClient } from '../src/generated/prisma/client.js';

/**
 * Idempotent portfolio demo dataset for Buildora.
 *
 * Every record uses a deterministic UUIDv7-shaped identifier (or a natural
 * unique key) and is written with `upsert`, so running the seed repeatedly
 * converges to the same catalog, vendors, demo accounts, orders and reviews.
 * Demo credentials are intentionally public and documented in the README.
 */

export const DEMO_PASSWORD = 'BuildoraDemo!2026';

/** Deterministic UUIDv7-shaped id (version 7 nibble + RFC 4122 variant). */
export function seedId(namespace: number, index: number): string {
  const ns = namespace.toString(16).padStart(4, '0');
  const idx = index.toString(16).padStart(12, '0');
  return `01900000-${ns}-7000-8000-${idx}`;
}

type Db = PrismaClient;

const ID = {
  categoryRoot: 1,
  categoryChild: 2,
  attribute: 3,
  attributeOption: 4,
  product: 5,
  variant: 6,
  listing: 7,
  order: 8,
  vendorOrder: 9,
  orderItem: 10,
  shipment: 11,
  payment: 12,
  review: 13,
  notification: 14,
  conversation: 15,
  message: 16,
  rfq: 17,
  quote: 18,
  coupon: 19,
} as const;

const CATEGORY_TREE: Record<string, string[]> = {
  'Cement & Concrete': ['Portland Cement', 'Ready-Mix Concrete', 'Mortar & Grout', 'Admixtures'],
  'Steel & Rebar': ['Deformed Rebar', 'Steel Mesh'],
  'Bricks & Blocks': ['Red Bricks', 'AAC Blocks'],
  'Tiles & Stone': ['Porcelain Tiles', 'Ceramic Tiles', 'Natural Stone'],
  'Paints & Finishes': ['Interior Paint', 'Exterior Paint', 'Putty & Fillers'],
  'Plumbing & Sanitary': ['Pipes & Fittings', 'Water Heaters'],
  Electrical: ['Cables & Wires', 'Lighting', 'Circuit Protection'],
  'Doors & Windows': ['Wooden Doors'],
  'Insulation & Waterproofing': ['Thermal Insulation', 'Waterproofing'],
  'Tools & Safety': ['Power Tools', 'Safety Equipment'],
};

const ATTRIBUTE_DEFS: { name: string; mode: 'PREDEFINED_ONLY' | 'FREE_FORM_ONLY' | 'BOTH'; dataType: 'TEXT' | 'NUMBER' | 'BOOLEAN'; options?: string[] }[] = [
  { name: 'Brand', mode: 'PREDEFINED_ONLY', dataType: 'TEXT', options: ['Nile', 'Sinai', 'Delta', 'Apex', 'Cleopatra'] },
  { name: 'Grade', mode: 'PREDEFINED_ONLY', dataType: 'TEXT', options: ['Standard', 'Premium'] },
  {
    name: 'Size',
    mode: 'PREDEFINED_ONLY',
    dataType: 'TEXT',
    options: [
      '25 kg', '50 kg', '20 L', '5 L', '20 kg', '25 mm', '20 mm', '12 mm', '16 mm', '50 L', '80 L',
      '2.5 mm²', '4 mm²', '5 cm', '60 × 60 cm', '80 × 80 cm', '20 × 120 cm', '40 × 60 cm', '30 × 60 cm',
      '20 × 20 × 60 cm', '2.5 × 6 m', '1 × 10 m', '90 × 210 cm', '25 × 25 cm',
    ],
  },
  { name: 'Color', mode: 'PREDEFINED_ONLY', dataType: 'TEXT', options: ['White', 'Ivory', 'Sand', 'Slate Grey', 'Warm Oak', 'Safety Yellow'] },
  { name: 'Finish', mode: 'PREDEFINED_ONLY', dataType: 'TEXT', options: ['Matte', 'Satin', 'Glossy'] },
  { name: 'Weight', mode: 'FREE_FORM_ONLY', dataType: 'NUMBER' },
];

interface VariantSeed {
  key: string;
  values: Record<string, string>;
  offers: { vendor: string; price: string; quantity: number }[];
}

interface ProductSeed {
  name: string;
  category: string;
  attributes: string[];
  variants: VariantSeed[];
}

const PRODUCTS: ProductSeed[] = [
  {
    name: 'Nile Portland Cement 50 kg',
    category: 'Cement & Concrete > Portland Cement',
    attributes: ['Brand', 'Grade', 'Size'],
    variants: [
      { key: '50 kg', values: { Size: '50 kg', Grade: 'Premium' }, offers: [{ vendor: 'nile-cement-co', price: '9.80', quantity: 240 }, { vendor: 'sinai-build-supply', price: '9.45', quantity: 180 }] },
      { key: '25 kg', values: { Size: '25 kg', Grade: 'Standard' }, offers: [{ vendor: 'nile-cement-co', price: '5.20', quantity: 150 }, { vendor: 'sinai-build-supply', price: '5.10', quantity: 120 }] },
    ],
  },
  {
    name: 'Rapid-Set Repair Mortar 25 kg',
    category: 'Cement & Concrete > Mortar & Grout',
    attributes: ['Brand', 'Size'],
    variants: [{ key: '25 kg', values: { Size: '25 kg' }, offers: [{ vendor: 'nile-cement-co', price: '14.50', quantity: 80 }] }],
  },
  {
    name: 'Ready-Mix Concrete C35',
    category: 'Cement & Concrete > Ready-Mix Concrete',
    attributes: ['Grade'],
    variants: [
      { key: 'Standard', values: { Grade: 'Standard' }, offers: [{ vendor: 'nile-cement-co', price: '95.00', quantity: 40 }, { vendor: 'sinai-build-supply', price: '92.00', quantity: 30 }] },
      { key: 'Premium', values: { Grade: 'Premium' }, offers: [{ vendor: 'nile-cement-co', price: '110.00', quantity: 25 }] },
    ],
  },
  {
    name: 'Concrete Waterproofing Admixture 20 L',
    category: 'Cement & Concrete > Admixtures',
    attributes: ['Brand', 'Size'],
    variants: [{ key: '20 L', values: { Size: '20 L' }, offers: [{ vendor: 'delta-finishing-studio', price: '38.00', quantity: 55 }] }],
  },
  {
    name: 'Deformed Steel Rebar 12 m',
    category: 'Steel & Rebar > Deformed Rebar',
    attributes: ['Brand', 'Size'],
    variants: [
      { key: '12 mm', values: { Size: '12 mm' }, offers: [{ vendor: 'apex-steel-electric', price: '11.20', quantity: 300 }, { vendor: 'sinai-build-supply', price: '11.45', quantity: 200 }] },
      { key: '16 mm', values: { Size: '16 mm' }, offers: [{ vendor: 'apex-steel-electric', price: '16.40', quantity: 220 }, { vendor: 'sinai-build-supply', price: '16.75', quantity: 160 }] },
    ],
  },
  {
    name: 'Welded Steel Mesh 2.5 × 6 m',
    category: 'Steel & Rebar > Steel Mesh',
    attributes: ['Brand', 'Size'],
    variants: [{ key: '2.5 × 6 m', values: { Size: '2.5 × 6 m' }, offers: [{ vendor: 'apex-steel-electric', price: '27.50', quantity: 90 }] }],
  },
  {
    name: 'Fired Clay Red Bricks (1000 pcs)',
    category: 'Bricks & Blocks > Red Bricks',
    attributes: ['Grade'],
    variants: [{ key: 'Standard', values: { Grade: 'Standard' }, offers: [{ vendor: 'sinai-build-supply', price: '145.00', quantity: 60 }, { vendor: 'nile-cement-co', price: '152.00', quantity: 40 }] }],
  },
  {
    name: 'AAC Lightweight Block 20 × 20 × 60 cm',
    category: 'Bricks & Blocks > AAC Blocks',
    attributes: ['Size'],
    variants: [
      { key: '20 cm', values: { Size: '20 × 20 × 60 cm' }, offers: [{ vendor: 'sinai-build-supply', price: '2.40', quantity: 1500 }] },
      { key: '15 cm', values: { Size: '20 × 20 × 60 cm' }, offers: [{ vendor: 'sinai-build-supply', price: '2.05', quantity: 1200 }] },
    ],
  },
  {
    name: 'Glazed Porcelain Floor Tile 60 × 60 cm',
    category: 'Tiles & Stone > Porcelain Tiles',
    attributes: ['Brand', 'Size', 'Color', 'Finish'],
    variants: [
      { key: '60×60 Slate Grey', values: { Size: '60 × 60 cm', Color: 'Slate Grey', Finish: 'Matte' }, offers: [{ vendor: 'delta-finishing-studio', price: '18.90', quantity: 420 }] },
      { key: '80×80 Ivory', values: { Size: '80 × 80 cm', Color: 'Ivory', Finish: 'Glossy' }, offers: [{ vendor: 'delta-finishing-studio', price: '27.50', quantity: 260 }] },
    ],
  },
  {
    name: 'Wood-Look Porcelain Tile 20 × 120 cm',
    category: 'Tiles & Stone > Porcelain Tiles',
    attributes: ['Color', 'Finish'],
    variants: [{ key: 'Warm Oak', values: { Color: 'Warm Oak', Finish: 'Matte' }, offers: [{ vendor: 'delta-finishing-studio', price: '22.40', quantity: 300 }] }],
  },
  {
    name: 'Egyptian Limestone Tile 40 × 60 cm',
    category: 'Tiles & Stone > Natural Stone',
    attributes: ['Color'],
    variants: [{ key: 'Sand', values: { Color: 'Sand' }, offers: [{ vendor: 'delta-finishing-studio', price: '24.00', quantity: 180 }] }],
  },
  {
    name: 'Ceramic Wall Tile 30 × 60 cm',
    category: 'Tiles & Stone > Ceramic Tiles',
    attributes: ['Color', 'Finish'],
    variants: [
      { key: 'Ivory Glossy', values: { Color: 'Ivory', Finish: 'Glossy' }, offers: [{ vendor: 'delta-finishing-studio', price: '11.90', quantity: 500 }] },
      { key: 'Sand Matte', values: { Color: 'Sand', Finish: 'Matte' }, offers: [{ vendor: 'delta-finishing-studio', price: '10.80', quantity: 350 }] },
    ],
  },
  {
    name: 'Premium Interior Emulsion Paint 20 L',
    category: 'Paints & Finishes > Interior Paint',
    attributes: ['Brand', 'Size', 'Finish'],
    variants: [
      { key: '20 L', values: { Size: '20 L', Finish: 'Matte' }, offers: [{ vendor: 'delta-finishing-studio', price: '58.00', quantity: 110 }] },
      { key: '5 L', values: { Size: '5 L', Finish: 'Matte' }, offers: [{ vendor: 'delta-finishing-studio', price: '18.50', quantity: 140 }] },
    ],
  },
  {
    name: 'Exterior Weather-Shield Paint 20 L',
    category: 'Paints & Finishes > Exterior Paint',
    attributes: ['Brand', 'Size'],
    variants: [{ key: '20 L', values: { Size: '20 L' }, offers: [{ vendor: 'delta-finishing-studio', price: '72.00', quantity: 70 }] }],
  },
  {
    name: 'Acrylic Wall Putty 20 kg',
    category: 'Paints & Finishes > Putty & Fillers',
    attributes: ['Brand', 'Size'],
    variants: [{ key: '20 kg', values: { Size: '20 kg' }, offers: [{ vendor: 'delta-finishing-studio', price: '16.75', quantity: 160 }] }],
  },
  {
    name: 'PPR Hot & Cold Water Pipe 25 mm (4 m)',
    category: 'Plumbing & Sanitary > Pipes & Fittings',
    attributes: ['Size'],
    variants: [
      { key: '25 mm', values: { Size: '25 mm' }, offers: [{ vendor: 'sinai-build-supply', price: '8.90', quantity: 400 }] },
      { key: '20 mm', values: { Size: '20 mm' }, offers: [{ vendor: 'sinai-build-supply', price: '6.40', quantity: 350 }] },
    ],
  },
  {
    name: 'Electric Storage Water Heater 50 L',
    category: 'Plumbing & Sanitary > Water Heaters',
    attributes: ['Brand', 'Size'],
    variants: [
      { key: '50 L', values: { Size: '50 L' }, offers: [{ vendor: 'sinai-build-supply', price: '132.00', quantity: 45 }] },
      { key: '80 L', values: { Size: '80 L' }, offers: [{ vendor: 'sinai-build-supply', price: '178.00', quantity: 30 }] },
    ],
  },
  {
    name: 'Copper Electrical Cable 2.5 mm² (100 m)',
    category: 'Electrical > Cables & Wires',
    attributes: ['Brand', 'Size'],
    variants: [
      { key: '2.5 mm²', values: { Size: '2.5 mm²' }, offers: [{ vendor: 'apex-steel-electric', price: '46.50', quantity: 120 }] },
      { key: '4 mm²', values: { Size: '4 mm²' }, offers: [{ vendor: 'apex-steel-electric', price: '71.00', quantity: 80 }] },
    ],
  },
  {
    name: 'LED Panel Light 60 × 60 cm 40 W',
    category: 'Electrical > Lighting',
    attributes: ['Brand'],
    variants: [{ key: 'Apex', values: { Brand: 'Apex' }, offers: [{ vendor: 'apex-steel-electric', price: '24.90', quantity: 150 }] }],
  },
  {
    name: 'Smart Circuit Breaker 32 A',
    category: 'Electrical > Circuit Protection',
    attributes: ['Brand'],
    variants: [{ key: 'Apex', values: { Brand: 'Apex' }, offers: [{ vendor: 'apex-steel-electric', price: '18.40', quantity: 200 }] }],
  },
  {
    name: 'Oak Veneer Interior Door 90 × 210 cm',
    category: 'Doors & Windows > Wooden Doors',
    attributes: ['Color'],
    variants: [{ key: 'Warm Oak', values: { Color: 'Warm Oak' }, offers: [{ vendor: 'delta-finishing-studio', price: '185.00', quantity: 35 }] }],
  },
  {
    name: 'Thermal Insulation Board 5 cm (per m²)',
    category: 'Insulation & Waterproofing > Thermal Insulation',
    attributes: ['Size'],
    variants: [{ key: '5 cm', values: { Size: '5 cm' }, offers: [{ vendor: 'apex-steel-electric', price: '7.60', quantity: 800 }] }],
  },
  {
    name: 'Self-Adhesive Waterproofing Membrane 1 × 10 m',
    category: 'Insulation & Waterproofing > Waterproofing',
    attributes: ['Brand', 'Size'],
    variants: [{ key: '1 × 10 m', values: { Size: '1 × 10 m' }, offers: [{ vendor: 'nile-cement-co', price: '64.00', quantity: 65 }] }],
  },
  {
    name: 'Cordless Hammer Drill 18 V',
    category: 'Tools & Safety > Power Tools',
    attributes: ['Brand'],
    variants: [{ key: 'Apex', values: { Brand: 'Apex' }, offers: [{ vendor: 'apex-steel-electric', price: '119.00', quantity: 40 }] }],
  },
  {
    name: 'Construction Safety Helmet',
    category: 'Tools & Safety > Safety Equipment',
    attributes: ['Color'],
    variants: [
      { key: 'White', values: { Color: 'White' }, offers: [{ vendor: 'apex-steel-electric', price: '9.50', quantity: 300 }] },
      { key: 'Safety Yellow', values: { Color: 'Safety Yellow' }, offers: [{ vendor: 'apex-steel-electric', price: '9.50', quantity: 250 }] },
    ],
  },
  {
    name: 'Anti-Slip Porcelain Pool Tile 25 × 25 cm',
    category: 'Tiles & Stone > Porcelain Tiles',
    attributes: ['Color', 'Finish'],
    variants: [{ key: 'Slate Grey', values: { Color: 'Slate Grey', Finish: 'Matte' }, offers: [{ vendor: 'delta-finishing-studio', price: '16.20', quantity: 220 }] }],
  },
];

const VENDORS = [
  {
    slug: 'nile-cement-co',
    name: 'Nile Cement Co.',
    email: 'contact@nilecement.demo',
    phone: '+201001234501',
    description: 'Cement, ready-mix concrete and waterproofing systems from established Egyptian producers.',
    shippingFee: '25.00',
    owner: { email: 'vendor@buildora.demo', firstName: 'Karim', lastName: 'Adel' },
  },
  {
    slug: 'sinai-build-supply',
    name: 'Sinai Build Supply',
    email: 'contact@sinaisupply.demo',
    phone: '+201001234502',
    description: 'Blocks, rebar, plumbing and water heaters for contractors and developers.',
    shippingFee: '30.00',
    owner: { email: 'vendor2@buildora.demo', firstName: 'Salma', lastName: 'Fathy' },
  },
  {
    slug: 'delta-finishing-studio',
    name: 'Delta Finishing Studio',
    email: 'contact@deltafinishing.demo',
    phone: '+201001234503',
    description: 'Tiles, paints and interior finishes curated for modern residential projects.',
    shippingFee: '20.00',
    owner: { email: 'vendor3@buildora.demo', firstName: 'Youssef', lastName: 'Samir' },
  },
  {
    slug: 'apex-steel-electric',
    name: 'Apex Steel & Electric',
    email: 'contact@apexbuild.demo',
    phone: '+201001234504',
    description: 'Steel, electrical, insulation and professional tools in one dependable supplier.',
    shippingFee: '22.00',
    owner: { email: 'vendor4@buildora.demo', firstName: 'Dina', lastName: 'Magdy' },
  },
];

const DEMO_USERS = [
  { email: 'admin@buildora.demo', firstName: 'Nour', lastName: 'Hassan', role: 'SUPER_ADMIN' as const },
  { email: 'customer@buildora.demo', firstName: 'Omar', lastName: 'Khaled', role: null },
  ...VENDORS.map((vendor) => ({ ...vendor.owner, role: null })),
];

const VENDOR_PERMISSION_KEYS = [
  'vendor.listings.manage',
  'vendor.inventory.manage',
  'vendor.orders.manage',
  'vendor.shipping.manage',
  'vendor.team.manage',
  'vendor.settings.manage',
];

async function hashDemoPassword(): Promise<string> {
  return argon2Hash(DEMO_PASSWORD.normalize('NFC'), {
    algorithm: 2 as Algorithm,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function seedDemo(prisma: Db, superAdminRoleId: string): Promise<void> {
  const passwordHash = await hashDemoPassword();

  // --- Users -------------------------------------------------------------
  const userIds = new Map<string, string>();
  for (const demo of DEMO_USERS) {
    const user = await prisma.user.upsert({
      where: { email: demo.email },
      create: {
        email: demo.email,
        passwordHash,
        firstName: demo.firstName,
        lastName: demo.lastName,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
      update: {
        firstName: demo.firstName,
        lastName: demo.lastName,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        passwordHash,
      },
    });
    userIds.set(demo.email, user.id);

    if (demo.role === 'SUPER_ADMIN') {
      await prisma.userPlatformRole.upsert({
        where: { userId_platformRoleId: { userId: user.id, platformRoleId: superAdminRoleId } },
        create: { userId: user.id, platformRoleId: superAdminRoleId },
        update: {},
      });
    }
  }

  // The repository owner's existing account also gets SUPER_ADMIN so the
  // deployed admin area can be demonstrated with their usual login.
  const owner = await prisma.user.findUnique({ where: { email: 'ahmed.monem.com@gmail.com' } });
  if (owner) {
    await prisma.userPlatformRole.upsert({
      where: { userId_platformRoleId: { userId: owner.id, platformRoleId: superAdminRoleId } },
      create: { userId: owner.id, platformRoleId: superAdminRoleId },
      update: {},
    });
  }

  // --- Categories --------------------------------------------------------
  const categoryIds = new Map<string, string>();
  const existingCategoryIds = new Set(
    (await prisma.category.findMany({ select: { id: true } })).map((row) => row.id),
  );
  let rootIndex = 1;
  let childIndex = 1;
  for (const [rootName, children] of Object.entries(CATEGORY_TREE)) {
    const rootId = seedId(ID.categoryRoot, rootIndex++);
    if (!existingCategoryIds.has(rootId)) {
      await prisma.category.create({ data: { id: rootId, name: rootName, parentId: null, status: 'ACTIVE' } });
    }
    categoryIds.set(rootName, rootId);

    for (const childName of children) {
      const childId = seedId(ID.categoryChild, childIndex++);
      if (!existingCategoryIds.has(childId)) {
        await prisma.category.create({ data: { id: childId, name: childName, parentId: rootId, status: 'ACTIVE' } });
      }
      categoryIds.set(`${rootName} > ${childName}`, childId);
    }
  }

  // --- Attributes + options ---------------------------------------------
  const attributeIds = new Map<string, string>();
  const optionIds = new Map<string, string>();
  let attrIndex = 1;
  let optionIndex = 1;
  for (const def of ATTRIBUTE_DEFS) {
    const attrId = seedId(ID.attribute, attrIndex++);
    await prisma.attribute.upsert({
      where: { name: def.name },
      create: { id: attrId, name: def.name, mode: def.mode, dataType: def.dataType },
      update: { mode: def.mode, dataType: def.dataType },
    });
    const stored = await prisma.attribute.findUniqueOrThrow({ where: { name: def.name } });
    attributeIds.set(def.name, stored.id);

    for (const label of def.options ?? []) {
      await prisma.attributeOption.upsert({
        where: { attributeId_label: { attributeId: stored.id, label } },
        create: { id: seedId(ID.attributeOption, optionIndex++), attributeId: stored.id, label },
        update: {},
      });
    }
  }

  // --- Vendors, owner roles and shipping rates --------------------------
  const vendorIds = new Map<string, string>();
  const existingVendors = await prisma.vendor.findMany({ select: { id: true, slug: true, status: true } });
  const existingVendorBySlug = new Map(existingVendors.map((row) => [row.slug, row]));
  for (const vendor of VENDORS) {
    const ownerId = userIds.get(vendor.owner.email)!;
    const existingVendor = existingVendorBySlug.get(vendor.slug);
    if (existingVendor) {
      vendorIds.set(vendor.slug, existingVendor.id);
      if (existingVendor.status !== 'ACTIVE') {
        await prisma.vendor.update({ where: { id: existingVendor.id }, data: { status: 'ACTIVE', verifiedAt: new Date(), suspendedAt: null } });
      }
      continue;
    }
    const record = await prisma.vendor.create({
      data: {
        name: vendor.name,
        slug: vendor.slug,
        legalName: `${vendor.name} LLC`,
        email: vendor.email,
        phone: vendor.phone,
        description: vendor.description,
        status: 'ACTIVE',
        verifiedAt: new Date(),
      },
    });
    vendorIds.set(vendor.slug, record.id);

    const ownerRole = await prisma.vendorRole.upsert({
      where: { vendorId_key: { vendorId: record.id, key: 'OWNER' } },
      create: { vendorId: record.id, key: 'OWNER', name: 'Owner', isSystem: true, isOwner: true },
      update: { name: 'Owner', isSystem: true, isOwner: true },
    });

    const member = await prisma.vendorMember.upsert({
      where: { vendorId_userId: { vendorId: record.id, userId: ownerId } },
      create: { vendorId: record.id, userId: ownerId, status: 'ACTIVE', jobTitle: 'Founder', joinedAt: new Date() },
      update: { status: 'ACTIVE', joinedAt: new Date() },
    });

    await prisma.vendorMemberRole.upsert({
      where: { vendorMemberId_vendorRoleId: { vendorMemberId: member.id, vendorRoleId: ownerRole.id } },
      create: { vendorId: record.id, vendorMemberId: member.id, vendorRoleId: ownerRole.id, assignedByUserId: ownerId },
      update: {},
    });

    for (const key of VENDOR_PERMISSION_KEYS) {
      const permission = await prisma.vendorPermission.upsert({
        where: { key },
        create: { key, description: `Vendor permission: ${key}` },
        update: {},
      });
      await prisma.vendorRolePermission.upsert({
        where: { vendorRoleId_permissionId: { vendorRoleId: ownerRole.id, permissionId: permission.id } },
        create: { vendorId: record.id, vendorRoleId: ownerRole.id, permissionId: permission.id },
        update: {},
      });
    }

    await prisma.vendorShippingRate.upsert({
      where: { vendorId_currency: { vendorId: record.id, currency: 'USD' } },
      create: { vendorId: record.id, currency: 'USD', fee: vendor.shippingFee },
      update: { fee: vendor.shippingFee },
    });
  }

  // --- Products, variants, listings, inventory ---------------------------
  const listingIds = new Map<string, string>();
  const existingProductIds = new Set(
    (await prisma.product.findMany({ select: { id: true } })).map((row) => row.id),
  );
  let productIndex = 1;
  let variantIndex = 1;
  let listingIndex = 1;
  for (const product of PRODUCTS) {
    const productId = seedId(ID.product, productIndex++);
    const categoryId = categoryIds.get(product.category);
    if (!categoryId) throw new Error(`Unknown category: ${product.category}`);

    if (existingProductIds.has(productId)) {
      // Already seeded in a previous run: advance deterministic id counters
      // and keep the listing lookup map usable for order seeding below.
      variantIndex += product.variants.length;
      for (const variant of product.variants) {
        for (const offer of variant.offers) {
          listingIds.set(`${product.name}|${variant.key}|${offer.vendor}`, seedId(ID.listing, listingIndex++));
        }
      }
      continue;
    }

    console.log(`Seeding product ${productIndex - 1}/${PRODUCTS.length}: ${product.name}`);
    await prisma.product.create({ data: { id: productId, name: product.name, primaryCategoryId: categoryId, status: 'PUBLISHED' } });

    for (const attributeName of product.attributes) {
      const attributeId = attributeIds.get(attributeName);
      if (!attributeId) throw new Error(`Unknown attribute: ${attributeName}`);
      await prisma.categoryAttribute.upsert({
        where: { categoryId_attributeId: { categoryId, attributeId } },
        create: { categoryId, attributeId, isRequired: false },
        update: {},
      });
      await prisma.productVariantDefiningAttribute.upsert({
        where: { productId_attributeId: { productId, attributeId } },
        create: { productId, attributeId },
        update: {},
      });
    }

    for (const variant of product.variants) {
      const variantId = seedId(ID.variant, variantIndex++);
      await prisma.productVariant.create({
        data: { id: variantId, productId, isDefault: variant.key === product.variants[0].key, status: 'ACTIVE', identityKey: variant.key },
      });

      for (const [attributeName, value] of Object.entries(variant.values)) {
        const attributeId = attributeIds.get(attributeName);
        if (!attributeId) throw new Error(`Unknown attribute: ${attributeName}`);
        await prisma.productVariantAttributeValue.create({ data: { variantId, attributeId, textValue: value } });
      }

      for (const offer of variant.offers) {
        const vendorId = vendorIds.get(offer.vendor);
        if (!vendorId) throw new Error(`Unknown vendor: ${offer.vendor}`);
        const listingId = seedId(ID.listing, listingIndex++);
        await prisma.vendorListing.create({
          data: { id: listingId, vendorId, variantId, price: offer.price, currency: 'USD', status: 'ACTIVE' },
        });
        await prisma.inventoryItem.create({ data: { listingId, quantity: offer.quantity, reserved: 0 } });
        listingIds.set(`${product.name}|${variant.key}|${offer.vendor}`, listingId);
      }
    }
  }

  // --- Coupons -----------------------------------------------------------
  const coupons = [
    { code: 'WELCOME10', discountType: 'PERCENTAGE' as const, discountValue: '10.00', maxRedemptions: 1000, perUserLimit: 1 },
    { code: 'SAVE15', discountType: 'FIXED_AMOUNT' as const, discountValue: '15.00', maxRedemptions: 200, perUserLimit: 1 },
  ];
  for (const [index, coupon] of coupons.entries()) {
    await prisma.coupon.upsert({
      where: { code: coupon.code },
      create: { id: seedId(ID.coupon, index + 1), ...coupon, status: 'ACTIVE' },
      update: { ...coupon, status: 'ACTIVE' },
    });
  }

  // --- Demo orders, shipments, payment and reviews -----------------------
  const customerId = userIds.get('customer@buildora.demo')!;
  const nileId = vendorIds.get('nile-cement-co')!;
  const deltaId = vendorIds.get('delta-finishing-studio')!;
  const apexId = vendorIds.get('apex-steel-electric')!;

  const order1Id = seedId(ID.order, 1);
  const existingOrder1 = await prisma.order.findUnique({ where: { id: order1Id } });
  if (!existingOrder1) {
    const cementListing = listingIds.get('Nile Portland Cement 50 kg|50 kg|nile-cement-co')!;
    const tileListing = listingIds.get('Glazed Porcelain Floor Tile 60 × 60 cm|60×60 Slate Grey|delta-finishing-studio')!;

    await prisma.order.create({
      data: {
        id: order1Id,
        userId: customerId,
        status: 'CONFIRMED',
        currency: 'USD',
        productSubtotal: '324.80',
        discountTotal: '0.00',
        shippingTotal: '45.00',
        total: '369.80',
      },
    });

    const vendorOrder1Id = seedId(ID.vendorOrder, 1);
    const vendorOrder2Id = seedId(ID.vendorOrder, 2);
    await prisma.vendorOrder.createMany({
      data: [
        {
          id: vendorOrder1Id, orderId: order1Id, vendorId: nileId, status: 'FULFILLED', currency: 'USD',
          productSubtotal: '98.00', discountAmount: '0.00', shippingFee: '25.00',
          commissionRate: '0.10', commissionAmount: '9.80', vendorPayout: '88.20', total: '123.00',
        },
        {
          id: vendorOrder2Id, orderId: order1Id, vendorId: deltaId, status: 'FULFILLED', currency: 'USD',
          productSubtotal: '226.80', discountAmount: '0.00', shippingFee: '20.00',
          commissionRate: '0.10', commissionAmount: '22.68', vendorPayout: '204.12', total: '246.80',
        },
      ],
    });

    await prisma.orderItem.createMany({
      data: [
        {
          id: seedId(ID.orderItem, 1), orderId: order1Id, vendorOrderId: vendorOrder1Id, listingId: cementListing,
          vendorId: nileId, productName: 'Nile Portland Cement 50 kg', quantity: 10,
          unitPrice: '9.80', discountAmount: '0.00', lineTotal: '98.00',
        },
        {
          id: seedId(ID.orderItem, 2), orderId: order1Id, vendorOrderId: vendorOrder2Id, listingId: tileListing,
          vendorId: deltaId, productName: 'Glazed Porcelain Floor Tile 60 × 60 cm', quantity: 12,
          unitPrice: '18.90', discountAmount: '0.00', lineTotal: '226.80',
        },
      ],
    });

    await prisma.payment.create({
      data: {
        id: seedId(ID.payment, 1), orderId: order1Id, provider: 'mock', status: 'PAID',
        amount: '369.80', currency: 'USD', providerPaymentId: 'seed-payment-1', idempotencyKey: 'seed-payment-1',
      },
    });

    await prisma.shipment.createMany({
      data: [
        {
          id: seedId(ID.shipment, 1), vendorOrderId: vendorOrder1Id, status: 'DELIVERED',
          carrier: 'Buildora Logistics', trackingNumber: 'BRD-1001',
          shippedAt: new Date(Date.now() - 5 * 86_400_000), deliveredAt: new Date(Date.now() - 3 * 86_400_000),
        },
        {
          id: seedId(ID.shipment, 2), vendorOrderId: vendorOrder2Id, status: 'DELIVERED',
          carrier: 'Delta Freight', trackingNumber: 'BRD-1002',
          shippedAt: new Date(Date.now() - 4 * 86_400_000), deliveredAt: new Date(Date.now() - 2 * 86_400_000),
        },
      ],
    });
  }

  await prisma.review.upsert({
    where: { orderItemId: seedId(ID.orderItem, 1) },
    create: {
      id: seedId(ID.review, 1), userId: customerId, orderItemId: seedId(ID.orderItem, 1), rating: 5,
      comment: 'Consistent quality and delivered on time — our go-to cement for slab work.',
    },
    update: { rating: 5, comment: 'Consistent quality and delivered on time — our go-to cement for slab work.' },
  });
  await prisma.review.upsert({
    where: { orderItemId: seedId(ID.orderItem, 2) },
    create: {
      id: seedId(ID.review, 2), userId: customerId, orderItemId: seedId(ID.orderItem, 2), rating: 4,
      comment: 'Great finish and accurate colour match; packaging could be sturdier.',
    },
    update: { rating: 4, comment: 'Great finish and accurate colour match; packaging could be sturdier.' },
  });

  const order2Id = seedId(ID.order, 2);
  const existingOrder2 = await prisma.order.findUnique({ where: { id: order2Id } });
  if (!existingOrder2) {
    const drillListing = listingIds.get('Cordless Hammer Drill 18 V|Apex|apex-steel-electric')!;
    const vendorOrder3Id = seedId(ID.vendorOrder, 3);
    await prisma.order.create({
      data: {
        id: order2Id, userId: customerId, status: 'PENDING', currency: 'USD',
        productSubtotal: '119.00', discountTotal: '0.00', shippingTotal: '22.00', total: '141.00',
      },
    });
    await prisma.vendorOrder.create({
      data: {
        id: vendorOrder3Id, orderId: order2Id, vendorId: apexId, status: 'PENDING', currency: 'USD',
        productSubtotal: '119.00', discountAmount: '0.00', shippingFee: '22.00',
        commissionRate: '0.10', commissionAmount: '11.90', vendorPayout: '107.10', total: '141.00',
      },
    });
    await prisma.orderItem.create({
      data: {
        id: seedId(ID.orderItem, 3), orderId: order2Id, vendorOrderId: vendorOrder3Id, listingId: drillListing,
        vendorId: apexId, productName: 'Cordless Hammer Drill 18 V', quantity: 1,
        unitPrice: '119.00', discountAmount: '0.00', lineTotal: '119.00',
      },
    });
  }

  // --- Notifications -----------------------------------------------------
  const notifications = [
    { userId: customerId, type: 'order.confirmed', title: 'Order confirmed', body: 'Your order of cement and porcelain tiles has been confirmed by 2 vendors.' },
    { userId: customerId, type: 'welcome', title: 'Welcome to Buildora', body: 'Browse verified vendors, request quotes and track every shipment in one place.' },
    { userId: userIds.get('vendor@buildora.demo')!, type: 'vendor.verified', title: 'Vendor account verified', body: 'Nile Cement Co. is now live in the Buildora marketplace.' },
    { userId: userIds.get('admin@buildora.demo')!, type: 'admin.summary', title: 'Marketplace snapshot ready', body: '4 verified vendors and 26 published products are live.' },
  ];
  for (const [index, notification] of notifications.entries()) {
    const id = seedId(ID.notification, index + 1);
    await prisma.notification.upsert({
      where: { id },
      create: { id, ...notification },
      update: { ...notification },
    });
  }

  // --- Conversation + messages ------------------------------------------
  const conversationId = seedId(ID.conversation, 1);
  const vendor1UserId = userIds.get('vendor@buildora.demo')!;
  await prisma.conversation.upsert({
    where: { id: conversationId },
    create: { id: conversationId, type: 'DIRECT', subject: 'Bulk cement pricing', createdById: customerId },
    update: { subject: 'Bulk cement pricing' },
  });
  const participants = [
    { userId: customerId, vendorId: null },
    { userId: vendor1UserId, vendorId: nileId },
  ];
  for (const participant of participants) {
    await prisma.conversationParticipant.upsert({
      where: { conversationId_userId: { conversationId, userId: participant.userId } },
      create: { conversationId, ...participant, lastReadAt: new Date() },
      update: { lastReadAt: new Date() },
    });
  }
  const messages = [
    { sender: customerId, body: 'Hi, do you offer bulk pricing on 500+ bags of Portland cement?' },
    { sender: vendor1UserId, body: 'Yes — we can quote tiered pricing for 500 bags. Delivery to New Cairo takes 2 business days.' },
    { sender: customerId, body: 'Perfect, please send the formal quote when ready.' },
  ];
  for (const [index, message] of messages.entries()) {
    const id = seedId(ID.message, index + 1);
    await prisma.message.upsert({
      where: { id },
      create: {
        id, conversationId, senderUserId: message.sender, senderVendorId: message.sender === vendor1UserId ? nileId : null,
        body: message.body, createdAt: new Date(Date.now() - (messages.length - index) * 3_600_000),
      },
      update: { body: message.body },
    });
  }

  // --- RFQ + quote -------------------------------------------------------
  const rfqId = seedId(ID.rfq, 1);
  await prisma.rfqRequest.upsert({
    where: { id: rfqId },
    create: {
      id: rfqId, requesterUserId: customerId, status: 'OPEN',
      subject: 'Bulk cement & rebar for a 6-floor residential building',
      description: 'Need 400 bags of 50 kg Portland cement and 6 tonnes of 12 mm rebar delivered to New Cairo in two phases.',
    },
    update: { status: 'OPEN' },
  });
  await prisma.rfqQuote.upsert({
    where: { rfqId_vendorId: { rfqId, vendorId: nileId } },
    create: {
      id: seedId(ID.quote, 1), rfqId, vendorId: nileId, submittedByUserId: vendor1UserId,
      price: '4850.00', message: 'Includes phased delivery to New Cairo and unloading at site.', status: 'SUBMITTED',
    },
    update: { price: '4850.00', status: 'SUBMITTED' },
  });

  console.log(
    `Demo seed complete: ${DEMO_USERS.length} users, ${Object.keys(CATEGORY_TREE).length} category roots, ${PRODUCTS.length} published products, ${VENDORS.length} active vendors.`,
  );
}
