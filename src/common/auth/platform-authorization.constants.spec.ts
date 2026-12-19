import { RECOGNIZED_VENDOR_PERMISSION_KEYS } from '../../modules/vendors/vendor-authorization.constants.js';
import {
  INVALID_PLATFORM_AUTHORIZATION_METADATA,
  isRecognizedPlatformPermissionKey,
  isSamePlatformAuthorizationRequirement,
  isValidPlatformAuthorizationRequirement,
  PLATFORM_AUTHORIZATION_METADATA_KEY,
  RECOGNIZED_PLATFORM_PERMISSION_KEYS,
} from './platform-authorization.constants.js';

describe('platform authorization constants', () => {
  it('contains exactly the approved permission tuple', () => {
    expect(RECOGNIZED_PLATFORM_PERMISSION_KEYS).toEqual([
      'platform.admin.view',
      'platform.admin.manage',
      'platform.catalog.manage',
      'platform.users.manage',
      'platform.vendors.manage',
      'platform.orders.manage',
      'platform.payments.manage',
      'platform.coupons.manage',
      'platform.security.manage',
    ]);
  });

  it('recognizes the exact approved key', () => {
    expect(isRecognizedPlatformPermissionKey('platform.catalog.manage')).toBe(true);
  });

  it('recognizes approved admin keys', () => {
    expect(isRecognizedPlatformPermissionKey('platform.admin.view')).toBe(true);
    expect(isRecognizedPlatformPermissionKey('platform.admin.manage')).toBe(true);
  });

  it('recognizes approved user/vendor/order/payment/coupon/security keys', () => {
    expect(isRecognizedPlatformPermissionKey('platform.users.manage')).toBe(true);
    expect(isRecognizedPlatformPermissionKey('platform.vendors.manage')).toBe(true);
    expect(isRecognizedPlatformPermissionKey('platform.orders.manage')).toBe(true);
    expect(isRecognizedPlatformPermissionKey('platform.payments.manage')).toBe(true);
    expect(isRecognizedPlatformPermissionKey('platform.coupons.manage')).toBe(true);
    expect(isRecognizedPlatformPermissionKey('platform.security.manage')).toBe(true);
  });

  it.each([
    'platform.catalog',
    'platform.catalog.manage.extra',
    'platform.catalog.manag',
    'platform.catalog.MANAGE',
    'platform.user.manage',
    '',
    42,
    null,
    undefined,
  ])('rejects unknown or prefix-like value %s', (value) => {
    expect(isRecognizedPlatformPermissionKey(value)).toBe(false);
  });

  it.each(RECOGNIZED_VENDOR_PERMISSION_KEYS)(
    'rejects vendor permission key %s',
    (permissionKey) => {
      expect(isRecognizedPlatformPermissionKey(permissionKey)).toBe(false);
    },
  );

  it('validates only complete permission requirements', () => {
    expect(
      isValidPlatformAuthorizationRequirement({
        kind: 'permission',
        permissionKey: 'platform.catalog.manage',
      }),
    ).toBe(true);
    expect(isValidPlatformAuthorizationRequirement({ kind: 'permission' })).toBe(false);
    expect(isValidPlatformAuthorizationRequirement({ kind: 'permission', permissionKey: '' })).toBe(
      false,
    );
    expect(isValidPlatformAuthorizationRequirement(INVALID_PLATFORM_AUTHORIZATION_METADATA)).toBe(
      false,
    );
  });

  it('compares requirements by exact permission key', () => {
    const requirement = { kind: 'permission', permissionKey: 'platform.catalog.manage' } as const;

    expect(isSamePlatformAuthorizationRequirement(requirement, { ...requirement })).toBe(true);
    expect(
      isSamePlatformAuthorizationRequirement(requirement, {
        kind: 'permission',
        permissionKey: 'platform.catalog.manage.extra',
      }),
    ).toBe(false);
  });

  it('uses dedicated metadata keys', () => {
    expect(PLATFORM_AUTHORIZATION_METADATA_KEY).toBe('platform-authorization:requirement');
    expect(INVALID_PLATFORM_AUTHORIZATION_METADATA).toBe('platform-authorization:invalid');
  });
});
