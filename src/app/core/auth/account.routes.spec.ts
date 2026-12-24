import { TestBed } from '@angular/core/testing';
import { RedirectFunction, Router, provideRouter } from '@angular/router';
import { accountAuthRoutes } from './account.routes';

describe('accountAuthRoutes', () => {
  it('sends /account/usage to the Statistics tab, keeping its query params', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const route = accountAuthRoutes.find((item) => item.path === 'account/usage');
    const redirect = route?.redirectTo as RedirectFunction;
    const target = TestBed.runInInjectionContext(() =>
      redirect({
        queryParams: { range: '7d', tab: 'overview' },
      } as unknown as Parameters<RedirectFunction>[0])
    );
    expect(TestBed.inject(Router).serializeUrl(target as never)).toBe(
      '/account?range=7d&tab=stats'
    );
  });
});
