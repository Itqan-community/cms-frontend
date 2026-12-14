import { authGuard } from './core/auth/guards/auth.guard';
import { routes } from './app.routes';

describe('app routes', () => {
  it('sends old links to the removed content standards page to the catalog', () => {
    const route = routes.find((r) => r.path === 'content-standards');

    expect(route?.redirectTo).toBe('/gallery');
    expect(route?.loadComponent).toBeUndefined();
  });

  it('sends signed-out users from the oauth consent page to login', () => {
    const route = routes.find((r) => r.path === 'oauth');

    expect(route?.canActivate).toEqual([authGuard]);
    expect(route?.loadChildren).toBeDefined();
  });
});
