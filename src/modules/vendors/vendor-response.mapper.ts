import type { Vendor } from '../../generated/prisma/client.js';
import type { VendorResponseDto } from './dto/vendor-response.dto.js';

export const VENDOR_RESPONSE_FIELDS = {
  id: true,
  name: true,
  slug: true,
  status: true,
  email: true,
  phone: true,
  description: true,
  createdAt: true,
} as const;

type VendorResponseSource = Pick<
  Vendor,
  'id' | 'name' | 'slug' | 'status' | 'email' | 'phone' | 'description' | 'createdAt'
>;

export function toVendorResponse(vendor: VendorResponseSource): VendorResponseDto {
  return {
    id: vendor.id,
    name: vendor.name,
    slug: vendor.slug,
    status: vendor.status,
    contactEmail: vendor.email,
    phone: vendor.phone,
    description: vendor.description,
    createdAt: vendor.createdAt,
  };
}
