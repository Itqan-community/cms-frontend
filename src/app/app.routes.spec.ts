import { routes } from './app.routes';

describe('app routes', () => {
  it('sends old links to the removed content standards page to the catalog', () => {
    const route = routes.find((r) => r.path === 'content-standards');

    expect(route?.redirectTo).toBe('/gallery');
    expect(route?.loadComponent).toBeUndefined();
  });
});
