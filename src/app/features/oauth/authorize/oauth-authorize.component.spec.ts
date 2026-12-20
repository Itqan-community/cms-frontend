import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture } from '@angular/core/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import {
  McpAuthorizationSummary,
  McpConsentService,
  MCP_SCOPE_READ,
  MCP_SCOPE_WRITE,
} from '../../../core/services/mcp-consent.service';
import { AuthService } from '../../../core/auth/services/auth.service';
import { BrowserLocation } from '../../../core/services/browser-location.service';
import { OAuthAuthorizeComponent } from './oauth-authorize.component';

const QUERY =
  'response_type=code&client_id=https%3A%2F%2Fclaude.ai%2Foauth%2Fmcp-oauth-client-metadata' +
  '&scope=mcp%3Aread+mcp%3Awrite&state=xyz';

function summary(overrides: Partial<McpAuthorizationSummary> = {}): McpAuthorizationSummary {
  return {
    client_host: 'claude.ai',
    client_name: 'Claude',
    preregistered: false,
    scopes: [MCP_SCOPE_READ, MCP_SCOPE_WRITE],
    publishers: [{ id: 7, name: 'Tafsir Center' }],
    redirect_host: 'claude.ai',
    is_staff: false,
    ...overrides,
  };
}

function apiError(status: number, body: Record<string, unknown>): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body });
}

describe('OAuthAuthorizeComponent', () => {
  let service: jasmine.SpyObj<McpConsentService>;
  let browser: jasmine.SpyObj<BrowserLocation>;
  let auth: {
    currentUser: ReturnType<typeof signal<{ id?: string; email: string } | null>>;
    logout: jasmine.Spy;
  };

  beforeEach(() => {
    service = jasmine.createSpyObj<McpConsentService>('McpConsentService', [
      'describeAuthorization',
      'decideAuthorization',
    ]);
    service.describeAuthorization.and.returnValue(of(summary()));
    service.decideAuthorization.and.returnValue(of({ redirect_to: 'https://claude.ai/cb?code=1' }));
    browser = jasmine.createSpyObj<BrowserLocation>('BrowserLocation', [
      'query',
      'assign',
      'isFramed',
    ]);
    browser.query.and.returnValue(QUERY);
    browser.isFramed.and.returnValue(false);
    auth = {
      currentUser: signal<{ id?: string; email: string } | null>({
        id: 'user-1',
        email: 'admin@tafsir.example',
      }),
      logout: jasmine.createSpy('logout').and.returnValue(of(undefined)),
    };

    TestBed.configureTestingModule({
      imports: [OAuthAuthorizeComponent, TranslateModule.forRoot()],
      providers: [
        { provide: McpConsentService, useValue: service },
        { provide: BrowserLocation, useValue: browser },
        { provide: AuthService, useValue: auth },
        provideNoopAnimations(),
      ],
    });
  });

  async function create() {
    const fixture = TestBed.createComponent(OAuthAuthorizeComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  function q(el: HTMLElement, testId: string): HTMLElement | null {
    return el.querySelector(`[data-testid="${testId}"]`);
  }

  function button(el: HTMLElement, testId: string): HTMLButtonElement {
    return q(el, testId) as HTMLButtonElement;
  }

  /** The `<button role="switch">` nz-switch renders inside the element with this test id. */
  function switchOf(el: HTMLElement, testId: string): HTMLButtonElement {
    return q(el, testId)!.querySelector('button') as HTMLButtonElement;
  }

  it('shows client host and requested scopes', async () => {
    const el: HTMLElement = (await create()).nativeElement;

    expect(q(el, 'oauth-framed')).toBeNull();
    expect(service.describeAuthorization).toHaveBeenCalledWith(QUERY);
    expect(q(el, 'oauth-client-host')!.textContent).toContain('claude.ai');
    expect(q(el, 'oauth-client-name')!.textContent).toContain('Claude');
    expect(q(el, 'oauth-redirect-host')!.textContent).toContain('claude.ai');
    expect(q(el, 'oauth-scope-read')!.textContent).toContain('OAUTH.SCOPES.READ');
    expect(q(el, 'oauth-scope-write')!.textContent).toContain('OAUTH.SCOPES.WRITE');
    expect(q(el, 'oauth-scope-write')!.textContent).toContain('OAUTH.SCOPES.WRITE_FINAL');
  });

  it('says which account is signed in', async () => {
    const el: HTMLElement = (await create()).nativeElement;

    expect(q(el, 'oauth-account')!.textContent).toContain('OAUTH.SIGNED_IN_AS');
    expect(q(el, 'oauth-account')!.textContent).toContain('admin@tafsir.example');
    expect(q(el, 'oauth-switch-account')!.textContent).toContain('OAUTH.NOT_YOU');
  });

  it('signs out and comes back to the same consent request for another account', async () => {
    const el: HTMLElement = (await create()).nativeElement;

    button(el, 'oauth-switch-account').click();

    expect(auth.logout).toHaveBeenCalledOnceWith(`/oauth/authorize?${QUERY}`);
    expect(service.decideAuthorization).not.toHaveBeenCalled();
  });

  it('does not offer another account while the decision is being sent', async () => {
    service.decideAuthorization.and.returnValue(new Subject<{ redirect_to: string }>());
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;

    button(el, 'oauth-allow').click();
    fixture.detectChanges();
    button(el, 'oauth-switch-account').click();

    expect(button(el, 'oauth-switch-account').disabled).toBeTrue();
    expect(auth.logout).not.toHaveBeenCalled();
  });

  it('names a pre-registered client and says Itqan registered it', async () => {
    service.describeAuthorization.and.returnValue(
      of(summary({ client_host: null, client_name: 'Itqan Desktop', preregistered: true }))
    );
    const el: HTMLElement = (await create()).nativeElement;

    expect(q(el, 'oauth-client-host')!.textContent).toContain('Itqan Desktop');
    expect(q(el, 'oauth-client-name')).toBeNull();
    expect(q(el, 'oauth-preregistered')!.textContent).toContain('OAUTH.PREREGISTERED');
  });

  const SEVERAL = [
    { id: 7, name: 'Tafsir Center' },
    { id: 9, name: 'Recitations House' },
  ];

  function tick(fixture: ComponentFixture<OAuthAuthorizeComponent>, id: number): void {
    const input = (fixture.nativeElement as HTMLElement).querySelector(
      `[data-testid="oauth-publisher-${id}"] input`
    ) as HTMLInputElement;
    input.click();
    fixture.detectChanges();
  }

  it('ticks the only publisher and still offers "all", which is live', async () => {
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;

    expect([...fixture.componentInstance.selectedIds()]).toEqual([7]);
    expect(q(el, 'oauth-all')).not.toBeNull();
    expect(button(el, 'oauth-allow').disabled).toBeFalse();

    (q(el, 'oauth-all')!.querySelector('input') as HTMLInputElement).click();
    fixture.detectChanges();
    button(el, 'oauth-allow').click();
    expect(service.decideAuthorization).toHaveBeenCalledWith(
      jasmine.objectContaining({ publisher_ids: [], all_publishers: true })
    );
  });

  it('sends nothing and reloads when another tab switched accounts', async () => {
    service.describeAuthorization.and.returnValue(of(summary({ publishers: SEVERAL })));
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;
    (q(el, 'oauth-all')!.querySelector('input') as HTMLInputElement).click();
    fixture.detectChanges();

    auth.currentUser.set({ id: 'user-2', email: 'staff@itqan.example' });
    fixture.detectChanges();
    button(el, 'oauth-allow').click();
    fixture.detectChanges();

    expect(service.decideAuthorization).not.toHaveBeenCalled();
    expect(service.describeAuthorization).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.error()).toBe('OAUTH.ERRORS.ACCOUNT_CHANGED');
    expect(fixture.componentInstance.allPublishers()).toBeFalse();
    expect(button(el, 'oauth-allow').disabled).toBeTrue();

    // The reloaded summary is the new account's: allowing now sends it.
    tick(fixture, 9);
    button(el, 'oauth-allow').click();
    expect(service.decideAuthorization).toHaveBeenCalledTimes(1);
  });

  it('requires a tick when the user has several publishers', async () => {
    service.describeAuthorization.and.returnValue(of(summary({ publishers: SEVERAL })));
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;

    expect(fixture.componentInstance.selectedIds().size).toBe(0);
    expect(button(el, 'oauth-allow').disabled).toBeTrue();
    expect(q(el, 'oauth-all')).not.toBeNull();

    tick(fixture, 9);
    expect(button(el, 'oauth-allow').disabled).toBeFalse();
    button(el, 'oauth-allow').click();
    expect(service.decideAuthorization).toHaveBeenCalledWith(
      jasmine.objectContaining({ publisher_ids: [9], all_publishers: false })
    );
  });

  it('all publishers disables the list, warns and sends all_publishers', async () => {
    service.describeAuthorization.and.returnValue(of(summary({ publishers: SEVERAL })));
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;
    tick(fixture, 7);

    (q(el, 'oauth-all')!.querySelector('input') as HTMLInputElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(q(el, 'oauth-all-warning')!.textContent).toContain('OAUTH.ALL_WARNING');
    expect(q(el, 'oauth-all-warning')!.textContent).not.toContain('OAUTH.ALL_WARNING_STAFF');
    expect(q(el, 'oauth-all')!.textContent).toContain('OAUTH.ALL_PUBLISHERS');
    expect(
      (q(el, 'oauth-publisher-7')!.querySelector('input') as HTMLInputElement).disabled
    ).toBeTrue();
    expect(button(el, 'oauth-allow').disabled).toBeFalse();
    button(el, 'oauth-allow').click();
    expect(service.decideAuthorization).toHaveBeenCalledWith(
      jasmine.objectContaining({ publisher_ids: [], all_publishers: true })
    );
  });

  it('uses the staff wording for staff', async () => {
    service.describeAuthorization.and.returnValue(
      of(summary({ publishers: SEVERAL, is_staff: true }))
    );
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;

    expect(q(el, 'oauth-all')!.textContent).toContain('OAUTH.ALL_PUBLISHERS_STAFF');
    (q(el, 'oauth-all')!.querySelector('input') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(q(el, 'oauth-all-warning')!.textContent).toContain('OAUTH.ALL_WARNING_STAFF');
  });

  it('shows search only above 8 publishers and filters by name', async () => {
    service.describeAuthorization.and.returnValue(of(summary({ publishers: SEVERAL })));
    expect(q((await create()).nativeElement, 'oauth-publisher-search')).toBeNull();

    const many = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, name: `Pub ${i + 1}` }));
    many[3] = { id: 4, name: 'دار التفسير' };
    many[4] = { id: 5, name: 'Recitations HOUSE' };
    service.describeAuthorization.and.returnValue(of(summary({ publishers: many })));
    const fixture = await create();
    const c = fixture.componentInstance;
    expect(q(fixture.nativeElement, 'oauth-publisher-search')).not.toBeNull();

    c.search.set('house');
    expect(c.filteredPublishers().map((p) => p.id)).toEqual([5]);
    c.search.set('التفسير');
    expect(c.filteredPublishers().map((p) => p.id)).toEqual([4]);
    c.search.set('');
    expect(c.filteredPublishers().length).toBe(9);
  });

  it('keeps ticks that the search hides', async () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, name: `Pub ${i + 1}` }));
    service.describeAuthorization.and.returnValue(of(summary({ publishers: many })));
    const fixture = await create();
    const c = fixture.componentInstance;

    c.toggle(2, true);
    c.search.set('Pub 5');
    c.toggle(5, true);
    c.decide(true);

    expect(service.decideAuthorization).toHaveBeenCalledWith(
      jasmine.objectContaining({ publisher_ids: [2, 5] })
    );
  });

  it('explains and offers only Cancel when the user has no publisher', async () => {
    service.describeAuthorization.and.returnValue(of(summary({ publishers: [] })));
    const el: HTMLElement = (await create()).nativeElement;

    expect(q(el, 'oauth-no-publishers')!.textContent).toContain('OAUTH.NO_PUBLISHERS');
    expect(q(el, 'oauth-allow')).toBeNull();
    expect(q(el, 'oauth-scope-write')).toBeNull();

    button(el, 'oauth-cancel').click();
    expect(service.decideAuthorization).toHaveBeenCalledWith(
      jasmine.objectContaining({
        query: QUERY,
        allow: false,
        publisher_ids: [],
        all_publishers: false,
      })
    );
    expect(browser.assign).toHaveBeenCalledWith('https://claude.ai/cb?code=1');
  });

  it('keeps write off by default and read always on', async () => {
    const el: HTMLElement = (await create()).nativeElement;

    const read = switchOf(el, 'oauth-scope-read');
    expect(read.classList).toContain('ant-switch-checked');
    expect(read.disabled).toBeTrue();
    const write = switchOf(el, 'oauth-scope-write');
    expect(write.classList).not.toContain('ant-switch-checked');
    expect(write.disabled).toBeFalse();

    button(el, 'oauth-allow').click();
    expect(service.decideAuthorization).toHaveBeenCalledWith({
      query: QUERY,
      publisher_ids: [7],
      all_publishers: false,
      scopes: [MCP_SCOPE_READ],
      allow: true,
    });
  });

  it('grants write only after the user turns it on', async () => {
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;

    switchOf(el, 'oauth-scope-write').click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(switchOf(el, 'oauth-scope-write').classList).toContain('ant-switch-checked');

    button(el, 'oauth-allow').click();
    expect(service.decideAuthorization).toHaveBeenCalledWith(
      jasmine.objectContaining({ scopes: [MCP_SCOPE_READ, MCP_SCOPE_WRITE] })
    );
  });

  it('does not offer write when the app did not ask for it', async () => {
    service.describeAuthorization.and.returnValue(of(summary({ scopes: [MCP_SCOPE_READ] })));
    const el: HTMLElement = (await create()).nativeElement;

    expect(q(el, 'oauth-scope-read')).not.toBeNull();
    expect(q(el, 'oauth-scope-write')).toBeNull();
  });

  it('allow posts decision and navigates to redirect_to', async () => {
    const el: HTMLElement = (await create()).nativeElement;

    button(el, 'oauth-allow').click();

    expect(service.decideAuthorization).toHaveBeenCalledOnceWith({
      query: QUERY,
      publisher_ids: [7],
      all_publishers: false,
      scopes: [MCP_SCOPE_READ],
      allow: true,
    });
    expect(browser.assign).toHaveBeenCalledOnceWith('https://claude.ai/cb?code=1');
  });

  it('cancel posts allow=false', async () => {
    service.decideAuthorization.and.returnValue(
      of({ redirect_to: 'https://claude.ai/cb?error=access_denied' })
    );
    const el: HTMLElement = (await create()).nativeElement;

    button(el, 'oauth-cancel').click();

    expect(service.decideAuthorization).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        query: QUERY,
        allow: false,
        publisher_ids: [],
        all_publishers: false,
      })
    );
    expect(browser.assign).toHaveBeenCalledOnceWith('https://claude.ai/cb?error=access_denied');
  });

  it('disables both buttons while the decision is being sent', async () => {
    const pending = new Subject<{ redirect_to: string }>();
    service.decideAuthorization.and.returnValue(pending);
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;

    button(el, 'oauth-allow').click();
    fixture.detectChanges();
    expect(button(el, 'oauth-allow').disabled).toBeTrue();
    expect(button(el, 'oauth-cancel').disabled).toBeTrue();

    fixture.componentInstance.decide(true);
    fixture.componentInstance.decide(false);
    expect(service.decideAuthorization).toHaveBeenCalledTimes(1);

    pending.next({ redirect_to: 'https://claude.ai/cb?code=1' });
    expect(browser.assign).toHaveBeenCalledOnceWith('https://claude.ai/cb?code=1');
  });

  it('shows backend error message', async () => {
    service.decideAuthorization.and.returnValue(
      throwError(() =>
        apiError(409, {
          error_name: 'connection_limit_reached',
          message: 'You have 10 connected apps. Revoke one in your profile to connect another.',
        })
      )
    );
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;

    button(el, 'oauth-allow').click();
    fixture.detectChanges();

    expect(q(el, 'oauth-error')!.textContent).toContain(
      'You have 10 connected apps. Revoke one in your profile to connect another.'
    );
    expect(browser.assign).not.toHaveBeenCalled();
    expect(button(el, 'oauth-allow').disabled).toBeFalse();
  });

  it('shows only the message when the client cannot be verified', async () => {
    service.describeAuthorization.and.returnValue(
      throwError(() =>
        apiError(400, {
          error_name: 'invalid_client',
          message: 'This app could not be verified.',
          extra: null,
        })
      )
    );
    const el: HTMLElement = (await create()).nativeElement;

    expect(q(el, 'oauth-error')!.textContent).toContain('This app could not be verified.');
    expect(q(el, 'oauth-return')).toBeNull();
    expect(q(el, 'oauth-allow')).toBeNull();
    expect(q(el, 'oauth-cancel')).toBeNull();
  });

  it('offers a way back to the app for other request errors', async () => {
    service.describeAuthorization.and.returnValue(
      throwError(() =>
        apiError(400, {
          error_name: 'invalid_scope',
          message: 'The app asked for a permission Fanar does not offer.',
          extra: { redirect_to: 'https://claude.ai/cb?error=invalid_scope' },
        })
      )
    );
    const el: HTMLElement = (await create()).nativeElement;

    expect(q(el, 'oauth-error')!.textContent).toContain(
      'The app asked for a permission Fanar does not offer.'
    );
    button(el, 'oauth-return').click();
    expect(browser.assign).toHaveBeenCalledOnceWith('https://claude.ai/cb?error=invalid_scope');
  });

  it('disables the way back after the first click', async () => {
    service.describeAuthorization.and.returnValue(
      throwError(() =>
        apiError(400, {
          error_name: 'invalid_request',
          message: 'The request has expired.',
          extra: { redirect_to: 'https://claude.ai/cb?error=invalid_request' },
        })
      )
    );
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;

    expect(button(el, 'oauth-return').type).toBe('button');
    button(el, 'oauth-return').click();
    fixture.detectChanges();

    expect(button(el, 'oauth-return').disabled).toBeTrue();
    fixture.componentInstance.returnToClient();
    expect(browser.assign).toHaveBeenCalledTimes(1);
  });

  it('says connecting apps is not available while MCP is off', async () => {
    service.describeAuthorization.and.returnValue(
      throwError(() =>
        apiError(404, {
          error_name: 'mcp_not_enabled',
          message: 'Connecting apps is not available.',
        })
      )
    );
    const el: HTMLElement = (await create()).nativeElement;

    expect(q(el, 'oauth-unavailable')!.textContent).toContain('OAUTH.NOT_AVAILABLE');
    expect(q(el, 'oauth-error')).toBeNull();
    expect(q(el, 'oauth-allow')).toBeNull();
    expect(q(el, 'oauth-cancel')).toBeNull();
    expect(q(el, 'oauth-return')).toBeNull();
  });

  it('refuses to show the consent inside a frame', async () => {
    browser.isFramed.and.returnValue(true);
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;

    expect(q(el, 'oauth-framed')!.textContent).toContain('OAUTH.FRAMED');
    expect(service.describeAuthorization).not.toHaveBeenCalled();
    expect(el.querySelector('button[data-testid^="oauth-"]')).toBeNull();
    expect(q(el, 'oauth-publishers')).toBeNull();
    expect(q(el, 'oauth-scope-read')).toBeNull();

    fixture.componentInstance.decide(false);
    expect(service.decideAuthorization).not.toHaveBeenCalled();
  });
});
