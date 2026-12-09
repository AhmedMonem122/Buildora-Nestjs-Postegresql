import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CheckoutDto } from './checkout.dto.js';

// Mirrors the global ValidationPipe options in
// src/bootstrap/configure-application.ts.
const options = { whitelist: true, forbidNonWhitelisted: true };

describe('CheckoutDto', () => {
  it('accepts a coupon-only body', async () => {
    const dto = plainToInstance(CheckoutDto, { couponCode: 'TEN' });
    await expect(validate(dto, options)).resolves.toHaveLength(0);
  });

  it('rejects a client-supplied shippingFees field', async () => {
    const dto = plainToInstance(CheckoutDto, {
      couponCode: 'TEN',
      shippingFees: [{ vendorId: '11111111-1111-4111-8111-111111111111', amount: 0 }],
    });

    const errors = await validate(dto, options);

    expect(errors.map((error) => error.property)).toContain('shippingFees');
  });
});
