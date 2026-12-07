import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator.js';
import { PublicCatalogController } from './public-catalog.controller.js';

describe('PublicCatalogController', () => {
  it('marks the categories route as public', () => {
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const handler = PublicCatalogController.prototype.list;

    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
  });
});
