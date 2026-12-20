import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { ModalOptions, NzModalService } from 'ng-zorro-antd/modal';
import { of, throwError } from 'rxjs';
import {
  McpConnection,
  McpConsentService,
  MCP_SCOPE_READ,
  MCP_SCOPE_WRITE,
} from '../../../../services/mcp-consent.service';
import { BrowserLocation } from '../../../../services/browser-location.service';
import { ConnectedAppsComponent } from './connected-apps.component';

const CONNECTIONS: McpConnection[] = [
  {
    id: 2,
    client_host: 'claude.ai',
    client_name: 'Claude',
    publishers: [{ id: 7, name: 'Tafsir Center' }],
    all_publishers: false,
    scopes: [MCP_SCOPE_READ, MCP_SCOPE_WRITE],
    created_at: '2026-12-10T09:00:00Z',
    last_used_at: '2026-12-12T09:00:00Z',
  },
  {
    id: 1,
    client_host: null,
    client_name: 'Itqan Desktop',
    publishers: [{ id: 9, name: 'Recitations House' }],
    all_publishers: false,
    scopes: [MCP_SCOPE_READ],
    created_at: '2026-12-01T09:00:00Z',
    last_used_at: null,
  },
];

describe('ConnectedAppsComponent', () => {
  let service: jasmine.SpyObj<McpConsentService>;
  let modal: jasmine.SpyObj<NzModalService>;
  let message: jasmine.SpyObj<NzMessageService>;
  let browser: jasmine.SpyObj<BrowserLocation>;

  beforeEach(() => {
    service = jasmine.createSpyObj<McpConsentService>('McpConsentService', [
      'listConnections',
      'revokeConnection',
    ]);
    service.listConnections.and.returnValue(of(CONNECTIONS));
    service.revokeConnection.and.returnValue(of(undefined));
    modal = jasmine.createSpyObj<NzModalService>('NzModalService', ['confirm']);
    message = jasmine.createSpyObj<NzMessageService>('NzMessageService', ['success', 'error']);
    browser = jasmine.createSpyObj<BrowserLocation>('BrowserLocation', ['isFramed']);
    browser.isFramed.and.returnValue(false);

    TestBed.configureTestingModule({
      imports: [ConnectedAppsComponent, TranslateModule.forRoot()],
      providers: [
        { provide: McpConsentService, useValue: service },
        { provide: NzMessageService, useValue: message },
        { provide: BrowserLocation, useValue: browser },
        provideNoopAnimations(),
      ],
    }).overrideProvider(NzModalService, { useValue: modal });
  });

  function create() {
    const fixture = TestBed.createComponent(ConnectedAppsComponent);
    fixture.detectChanges();
    return fixture;
  }

  function rows(el: HTMLElement): HTMLElement[] {
    return Array.from(el.querySelectorAll('[data-testid="connected-app"]'));
  }

  /** Runs the confirm dialog's OK handler, as clicking OK would. */
  function confirmRevoke(): Promise<void> {
    const options = modal.confirm.calls.mostRecent().args[0] as ModalOptions;
    return (options.nzOnOk as () => Promise<void>)();
  }

  describe('publishers', () => {
    let current: ComponentFixture<ConnectedAppsComponent> | undefined;

    function withPublishers(names: string[], all = false): HTMLElement {
      service.listConnections.and.returnValue(
        of([
          {
            ...CONNECTIONS[0],
            all_publishers: all,
            publishers: names.map((name, i) => ({ id: i + 1, name })),
          },
        ])
      );
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('en', {
        PROFILE: {
          CONNECTED_APPS: {
            ALL_PUBLISHERS: 'All publishers',
            MORE: '+{{count}} more',
            SHOW_LESS: 'Show less',
            SEPARATOR: ', ',
          },
        },
      });
      translate.use('en');
      current = create();
      return current.nativeElement;
    }

    function publishersOf(el: HTMLElement): HTMLElement {
      return el.querySelector('[data-testid="connected-app-publishers"]') as HTMLElement;
    }

    it('says "All publishers" for an all-publishers connection', () => {
      const el = withPublishers([], true);

      expect(publishersOf(el).textContent).toContain('All publishers');
    });

    it('lists two publishers by name', () => {
      const el = withPublishers(['Tafsir Center', 'Recitations House']);

      expect(publishersOf(el).textContent).toContain('Tafsir Center');
      expect(publishersOf(el).textContent).toContain('Recitations House');
      expect(publishersOf(el).textContent).not.toContain('more');
    });

    it('has no "more" button for three or fewer publishers, or for all', () => {
      expect(
        withPublishers(['A', 'B', 'C']).querySelector('[data-testid="connected-app-more"]')
      ).toBeNull();
      expect(
        withPublishers(['A', 'B', 'C', 'D'], true).querySelector(
          '[data-testid="connected-app-more"]'
        )
      ).toBeNull();
    });

    it('shows the first three and a "+2 more" button that opens and closes the full list', () => {
      const names = ['A One', 'B Two', 'C Three', 'D Four', 'E Five'];
      const el = withPublishers(names);
      const more = () =>
        el.querySelector('[data-testid="connected-app-more"]') as HTMLButtonElement;
      const detect = () => current!.detectChanges();

      expect(publishersOf(el).textContent).toContain('C Three');
      expect(publishersOf(el).textContent).not.toContain('D Four');
      expect(more().textContent).toContain('+2 more');
      expect(more().getAttribute('aria-expanded')).toBe('false');
      expect(more().tagName).toBe('BUTTON');

      more().click();
      detect();

      expect(publishersOf(el).textContent).toContain(names.join(', '));
      expect(more().textContent).toContain('Show less');
      expect(more().getAttribute('aria-expanded')).toBe('true');

      more().click();
      detect();

      expect(publishersOf(el).textContent).not.toContain('D Four');
      expect(more().textContent).toContain('+2 more');
    });
  });

  it('lists connections and revokes one', async () => {
    const fixture = create();
    const el: HTMLElement = fixture.nativeElement;

    expect(rows(el).length).toBe(2);
    expect(rows(el)[0].textContent).toContain('claude.ai');
    expect(rows(el)[0].textContent).toContain('Claude');
    expect(rows(el)[0].textContent).toContain('Tafsir Center');
    expect(rows(el)[0].textContent).toContain('OAUTH.SCOPES.READ');
    expect(rows(el)[0].textContent).toContain('OAUTH.SCOPES.WRITE');
    expect(rows(el)[1].textContent).toContain('Itqan Desktop');
    expect(rows(el)[1].textContent).not.toContain('OAUTH.SCOPES.WRITE');
    expect(rows(el)[1].textContent).toContain('PROFILE.CONNECTED_APPS.NEVER_USED');
    expect(el.textContent).toContain('PROFILE.CONNECTED_APPS.LIMIT_NOTE');

    (rows(el)[0].querySelector('[data-testid="connected-app-revoke"]') as HTMLElement).click();
    expect(modal.confirm).toHaveBeenCalledTimes(1);
    expect(service.revokeConnection).not.toHaveBeenCalled();

    await confirmRevoke();
    fixture.detectChanges();

    expect(service.revokeConnection).toHaveBeenCalledOnceWith(2);
    expect(rows(el).length).toBe(1);
    expect(rows(el)[0].textContent).toContain('Itqan Desktop');
    expect(message.success).toHaveBeenCalled();
  });

  it('drops a row the backend no longer has', async () => {
    service.revokeConnection.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 404,
            error: { error_name: 'connection_not_found', message: 'Connection not found.' },
          })
      )
    );
    const fixture = create();
    const el: HTMLElement = fixture.nativeElement;

    (rows(el)[0].querySelector('[data-testid="connected-app-revoke"]') as HTMLElement).click();
    await confirmRevoke();
    fixture.detectChanges();

    expect(message.error).toHaveBeenCalledOnceWith('Connection not found.');
    expect(rows(el).length).toBe(1);
  });

  it('shows names in the revoke dialog as text, never as markup', () => {
    service.listConnections.and.returnValue(
      of([
        {
          ...CONNECTIONS[1],
          client_name: '<img src=x onerror=alert(1)>Claude',
          publishers: [{ id: 7, name: '<b>Tafsir</b> & "Co"' }],
        },
      ])
    );
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      PROFILE: {
        CONNECTED_APPS: {
          REVOKE_TITLE: 'Revoke {{app}}?',
          REVOKE_BODY: 'Stops with {{publisher}}.',
        },
      },
    });
    translate.use('en');
    const el: HTMLElement = create().nativeElement;

    (el.querySelector('[data-testid="connected-app-revoke"]') as HTMLElement).click();
    const options = modal.confirm.calls.mostRecent().args[0] as ModalOptions;

    expect(options.nzTitle).toContain('&lt;img src=x onerror=alert(1)&gt;Claude');
    expect(options.nzTitle).not.toContain('<img');
    expect(options.nzContent).toContain('&lt;b&gt;Tafsir&lt;/b&gt; &amp; &quot;Co&quot;');
  });

  it('hides revoke inside a frame', () => {
    browser.isFramed.and.returnValue(true);
    const fixture = create();
    const el: HTMLElement = fixture.nativeElement;

    expect(rows(el).length).toBe(2);
    expect(el.querySelector('[data-testid="connected-app-revoke"]')).toBeNull();
    fixture.componentInstance.confirmRevoke(CONNECTIONS[0]);
    expect(modal.confirm).not.toHaveBeenCalled();
  });

  it('shows the empty state when no app is connected', () => {
    service.listConnections.and.returnValue(of([]));
    const el: HTMLElement = create().nativeElement;

    expect(rows(el).length).toBe(0);
    expect(el.querySelector('[data-testid="connected-apps-empty"]')!.textContent).toContain(
      'PROFILE.CONNECTED_APPS.EMPTY'
    );
  });

  it('shows the backend message when revoking fails and keeps the row', async () => {
    service.revokeConnection.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 500,
            error: { error_name: 'server_error', message: 'Database is unavailable right now.' },
          })
      )
    );
    const fixture = create();
    const el: HTMLElement = fixture.nativeElement;

    (rows(el)[0].querySelector('[data-testid="connected-app-revoke"]') as HTMLElement).click();
    await confirmRevoke();
    fixture.detectChanges();

    expect(message.error).toHaveBeenCalledOnceWith('Database is unavailable right now.');
    expect(rows(el).length).toBe(2);
  });

  it('reports itself unavailable and shows nothing while MCP is off', () => {
    service.listConnections.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 404,
            error: { error_name: 'mcp_not_enabled', message: 'Not available.' },
          })
      )
    );
    const fixture = TestBed.createComponent(ConnectedAppsComponent);
    let unavailable = 0;
    fixture.componentInstance.unavailable.subscribe(() => unavailable++);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(unavailable).toBe(1);
    expect(el.querySelector('[data-testid="connected-apps-error"]')).toBeNull();
    expect(el.textContent).not.toContain('PROFILE.CONNECTED_APPS.LIMIT_NOTE');
  });

  it('shows the backend message when the list cannot load', () => {
    service.listConnections.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 500,
            error: { error_name: 'server_error', message: 'Database is unavailable right now.' },
          })
      )
    );
    const el: HTMLElement = create().nativeElement;

    expect(el.querySelector('[data-testid="connected-apps-error"]')!.textContent).toContain(
      'Database is unavailable right now.'
    );
  });
});
