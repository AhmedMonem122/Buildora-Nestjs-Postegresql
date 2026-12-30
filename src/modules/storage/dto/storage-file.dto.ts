import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** A persisted object in the authenticated user's private storage prefix. */
export class StorageFileDto {
  @ApiProperty({ example: 'users/01900000-0000-7000-8000-000000000001/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0-invoice.pdf' })
  path!: string;

  @ApiProperty({ example: 'invoice.pdf', description: 'Display name (the storage UUID prefix is stripped).' })
  name!: string;

  @ApiProperty({ example: 182044, description: 'Size in bytes.' })
  size!: number;

  @ApiPropertyOptional({ example: 'application/pdf', nullable: true })
  mimetype!: string | null;

  @ApiPropertyOptional({ example: '2026-12-30T18:22:10.000Z', nullable: true })
  updatedAt!: string | null;
}
