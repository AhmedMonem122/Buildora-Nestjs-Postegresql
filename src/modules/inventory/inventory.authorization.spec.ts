import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { InventoryController } from './inventory.controller.js';
import { VENDOR_AUTHORIZATION_METADATA_KEY } from '../vendors/vendor-authorization.constants.js';

describe('Inventory authorization', () => {
  it('requires an active vendor membership on the controller', () => {
    const reflector = new Reflector();
    const requirement = reflector.get(VENDOR_AUTHORIZATION_METADATA_KEY, InventoryController);

    expect(requirement).toEqual({ kind: 'membership' });
  });
});
