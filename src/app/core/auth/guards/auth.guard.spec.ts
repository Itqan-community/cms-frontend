import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { filter, firstValueFrom } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { authGuard } from './auth.guard';

@Component({ standalone: true, template: '' })
class BlankComponent {}

/** What `/o/authorize/` sends the browser to: the client's OAuth query, unchanged. */
const OAUTH_URL =
  '/oauth/authorize?response_type=code' +
  '&client_id=https%3A%2F%2Fclaude.ai%2Foauth%2Fmcp-oauth-client-metadata' +
  '&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback' +
  '&scope=mcp%3Aread+mcp%3Awrite&state=a%26b%3Dc&code_challenge=abc-_123' +
  '&code_challenge_method=S256&resource=https%3A%2F%2Fapi.cms.itqan.dev%2Fmcp';

describe('authGuard', () => {
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideRouter([
          { path: 'oauth/authorize', canActivate: [authGuard], component: BlankComponent },
          { path: 'account/login', component: BlankComponent },
        ]),
        {
          provide: AuthService,
          useValue: {
            authReady: signal(true),
            canActivateAsLoggedIn: () => false,
            takeSessionEndedNotice: () => null,
          },
        },
        {
          provide: NzMessageService,
          useValue: jasmine.createSpyObj('NzMessageService', ['warning']),
        },
      ],
    });
    router = TestBed.inject(Router);
  });

  /** Opens `url` signed out and waits for the guard's redirect to login to finish. */
  async function navigate(url: string): Promise<void> {
    const loginReached = firstValueFrom(
      router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
    );
    const blocked = router.navigateByUrl(url);
    TestBed.tick(); // runs the effect behind waitUntilAuthReady()
    expect(await blocked).toBeFalse();
    await loginReached;
  }

  function nextParam(): string {
    return router.parseUrl(router.url).queryParams['next'] as string;
  }

  it('authGuard keeps oauth query in return url', async () => {
    await navigate(OAUTH_URL);

    expect(router.url.split('?')[0]).toBe('/account/login');
    const next = nextParam();
    expect(next.split('?')[0]).toBe('/oauth/authorize');
    // Every OAuth parameter comes back with the same value after login.
    const expected = router.parseUrl(OAUTH_URL).queryParams;
    expect(router.parseUrl(next).queryParams).toEqual(expected);
    expect(expected['state']).toBe('a&b=c');
    expect(expected['scope']).toBe('mcp:read mcp:write');
  });

  it('puts an in-app path in the return url, never the client redirect uri', async () => {
    await navigate('/oauth/authorize?redirect_uri=https%3A%2F%2Fevil.example%2Fcb&state=x');

    const next = nextParam();
    expect(next.startsWith('/oauth/authorize?')).toBeTrue();
    expect(next.startsWith('//')).toBeFalse();
  });
});
