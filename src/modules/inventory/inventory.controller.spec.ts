import { describe, expect, it, vi } from 'vitest';
import { InventoryController } from './inventory.controller.js';

describe('InventoryController', () => {
  const service = {
    get: vi.fn(),
    set: vi.fn(),
    adjust: vi.fn(),
  } as any;

  const controller = new InventoryController(service);

  it('delegates GET to InventoryService.get', async () => {
    await controller.get('vendor-id', 'listing-id');
    expect(service.get).toHaveBeenCalledWith('vendor-id', 'listing-id');
  });

  it('delegates POST to InventoryService.set', async () => {
    const dto = { quantity: 10 } as any;
    await controller.set('vendor-id', 'listing-id', dto);
    expect(service.set).toHaveBeenCalledWith('vendor-id', 'listing-id', dto);
  });

  it('delegates PATCH adjust to InventoryService.adjust', async () => {
    const dto = { delta: 5 } as any;
    await controller.adjust('vendor-id', 'listing-id', dto);
    expect(service.adjust).toHaveBeenCalledWith('vendor-id', 'listing-id', dto);
  });
});
