import {
  INVALID_PLATFORM_AUTHORIZATION_METADATA,
  PLATFORM_AUTHORIZATION_METADATA_KEY,
} from '../auth/platform-authorization.constants.js';
import { RequirePlatformPermission } from './require-platform-permission.decorator.js';

class TestController {
  @RequirePlatformPermission('platform.catalog.manage')
  permission(): void {}
}

@RequirePlatformPermission('platform.catalog.manage')
class CatalogAdminController {}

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

describe('RequirePlatformPermission', () => {
  it('stores the exact permission requirement on a method', () => {
    expect(
      Reflect.getOwnMetadata(
        PLATFORM_AUTHORIZATION_METADATA_KEY,
        methodFor(TestController.prototype, 'permission'),
      ),
    ).toEqual({ kind: 'permission', permissionKey: 'platform.catalog.manage' });
  });

  it('stores the exact permission requirement on a controller', () => {
    expect(
      Reflect.getOwnMetadata(PLATFORM_AUTHORIZATION_METADATA_KEY, CatalogAdminController),
    ).toEqual({
      kind: 'permission',
      permissionKey: 'platform.catalog.manage',
    });
  });

  it('marks stacked conflicting requirements as invalid', () => {
    class ConflictController {
      method(): void {}
    }

    const descriptor = Object.getOwnPropertyDescriptor(ConflictController.prototype, 'method');

    if (descriptor === undefined) {
      throw new Error('Test method descriptor is missing.');
    }

    (RequirePlatformPermission('platform.catalog.manage') as AppliedMethodDecorator)(
      ConflictController.prototype,
      'method',
      descriptor,
    );
    (RequirePlatformPermission('platform.catalog.manage.extra') as AppliedMethodDecorator)(
      ConflictController.prototype,
      'method',
      descriptor,
    );

    expect(
      Reflect.getOwnMetadata(
        PLATFORM_AUTHORIZATION_METADATA_KEY,
        methodFor(ConflictController.prototype, 'method'),
      ),
    ).toBe(INVALID_PLATFORM_AUTHORIZATION_METADATA);
  });
});
