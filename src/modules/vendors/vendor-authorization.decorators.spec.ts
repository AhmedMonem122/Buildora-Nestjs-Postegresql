import {
  INVALID_VENDOR_AUTHORIZATION_METADATA,
  VENDOR_AUTHORIZATION_METADATA_KEY,
} from './vendor-authorization.constants.js';
import { RequireVendorMembership } from './decorators/require-vendor-membership.decorator.js';
import { RequireVendorOwner } from './decorators/require-vendor-owner.decorator.js';
import { RequireVendorPermission } from './decorators/require-vendor-permission.decorator.js';

class TestController {
  @RequireVendorMembership()
  membership(): void {}

  @RequireVendorOwner()
  owner(): void {}

  @RequireVendorPermission('vendor.member.manage')
  permission(): void {}
}

@RequireVendorOwner()
class OwnerController {}

type AppliedMethodDecorator = (
  target: object,
  propertyKey: string | symbol,
  descriptor: PropertyDescriptor,
) => PropertyDescriptor | void;

function methodFor(target: object, name: string): object {
  const descriptor: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(target, name);
  const value: unknown = descriptor?.value;

  if (typeof value !== 'function') {
    throw new Error(`Test method ${name} is missing.`);
  }

  return value;
}

describe('vendor authorization decorators', () => {
  it('stores the membership requirement on a method', () => {
    expect(
      Reflect.getOwnMetadata(
        VENDOR_AUTHORIZATION_METADATA_KEY,
        methodFor(TestController.prototype, 'membership'),
      ),
    ).toEqual({
      kind: 'membership',
    });
  });

  it('stores the owner requirement on a method and a controller', () => {
    expect(
      Reflect.getOwnMetadata(
        VENDOR_AUTHORIZATION_METADATA_KEY,
        methodFor(TestController.prototype, 'owner'),
      ),
    ).toEqual({ kind: 'owner' });
    expect(Reflect.getOwnMetadata(VENDOR_AUTHORIZATION_METADATA_KEY, OwnerController)).toEqual({
      kind: 'owner',
    });
  });

  it('stores the exact permission key', () => {
    expect(
      Reflect.getOwnMetadata(
        VENDOR_AUTHORIZATION_METADATA_KEY,
        methodFor(TestController.prototype, 'permission'),
      ),
    ).toEqual({ kind: 'permission', permissionKey: 'vendor.member.manage' });
  });

  it('marks stacked conflicting requirements as invalid', () => {
    class ConflictController {
      method(): void {}
    }

    const descriptor = Object.getOwnPropertyDescriptor(ConflictController.prototype, 'method');

    if (descriptor === undefined) {
      throw new Error('Test method descriptor is missing.');
    }

    (RequireVendorMembership() as AppliedMethodDecorator)(
      ConflictController.prototype,
      'method',
      descriptor,
    );
    (RequireVendorOwner() as AppliedMethodDecorator)(
      ConflictController.prototype,
      'method',
      descriptor,
    );

    expect(
      Reflect.getOwnMetadata(
        VENDOR_AUTHORIZATION_METADATA_KEY,
        methodFor(ConflictController.prototype, 'method'),
      ),
    ).toBe(INVALID_VENDOR_AUTHORIZATION_METADATA);
  });
});
