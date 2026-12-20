import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { AuthService } from '../../../core/auth/services/auth.service';
import { BrowserLocation } from '../../../core/services/browser-location.service';
import {
  McpAuthorizationSummary,
  McpConsentService,
  MCP_SCOPE_READ,
  MCP_SCOPE_WRITE,
} from '../../../core/services/mcp-consent.service';
import { LangSwitchComponent } from '../../../shared/components/lang-switch/lang-switch.component';
import { resolveApiErrorMessage } from '../../../shared/utils/api-error-resolver.util';

const SEARCH_FROM = 8;

/** `extra.redirect_to` on an OAuth request error: sends the user back to the client with it. */
function errorRedirect(err: unknown): string | null {
  if (!(err instanceof HttpErrorResponse) || !err.error || typeof err.error !== 'object') {
    return null;
  }
  const extra = (err.error as { extra?: unknown }).extra;
  const target =
    extra && typeof extra === 'object' ? (extra as { redirect_to?: unknown }).redirect_to : null;
  return typeof target === 'string' && target ? target : null;
}

/**
 * Consent for an app (Claude, …) connecting to Fanar. The backend's `/o/authorize/` sends the
 * browser here with the client's OAuth query; the user picks the publishers (or all of them)
 * and whether to allow write access, and the backend's answer says where the browser goes next.
 */
@Component({
  standalone: true,
  selector: 'app-oauth-authorize',
  imports: [
    FormsModule,
    TranslatePipe,
    NzAlertModule,
    NzButtonModule,
    NzCheckboxModule,
    NzInputModule,
    NzSkeletonModule,
    NzSwitchModule,
    LangSwitchComponent,
  ],
  templateUrl: './oauth-authorize.component.html',
  styleUrls: ['./oauth-authorize.component.less'],
})
export class OAuthAuthorizeComponent implements OnInit {
  private readonly consent = inject(McpConsentService);
  private readonly browser = inject(BrowserLocation);
  private readonly translate = inject(TranslateService);
  private readonly title = inject(Title);
  private readonly auth = inject(AuthService);

  /** Read once: the same query goes to the summary and to the decision. */
  private query = '';
  /**
   * The account the summary was loaded for. "All my publishers" means that account's publishers,
   * so a decision is never sent for another account that a second tab signed in meanwhile.
   */
  private loadedFor: string | null = null;

  /**
   * Inside another site's frame the page could be clickjacked, also when it was reached by
   * in-app navigation from a document the `/oauth/*` headers don't cover: show nothing to act on.
   */
  readonly framed = signal(false);
  readonly loading = signal(true);
  /** The backend has MCP switched off (404): connecting apps is not available. */
  readonly unavailable = signal(false);
  readonly summary = signal<McpAuthorizationSummary | null>(null);
  readonly error = signal('');
  /** Where "Return to the app" goes after a request error; `null` when the client is unverified. */
  readonly returnTo = signal<string | null>(null);
  /** Publishers the user ticked; kept when the search hides them. */
  readonly selectedIds = signal<ReadonlySet<number>>(new Set());
  /** Live "all": covers publishers joined (staff: created) later, so no ids are sent. */
  readonly allPublishers = signal(false);
  readonly search = signal('');
  readonly allowWrite = signal(false);
  readonly submitting = signal(false);

  readonly writeRequested = computed(
    () => this.summary()?.scopes.includes(MCP_SCOPE_WRITE) ?? false
  );
  readonly hasPublishers = computed(() => (this.summary()?.publishers.length ?? 0) > 0);
  /** Below this many publishers a search box is more clutter than help. */
  readonly showSearch = computed(() => (this.summary()?.publishers.length ?? 0) > SEARCH_FROM);
  readonly filteredPublishers = computed(() => {
    const all = this.summary()?.publishers ?? [];
    const term = this.search().trim().toLocaleLowerCase();
    return term ? all.filter((p) => p.name.toLocaleLowerCase().includes(term)) : all;
  });
  readonly canAllow = computed(
    () => (this.allPublishers() || this.selectedIds().size > 0) && !this.submitting()
  );
  /** The account being connected, so a user with two accounts can tell which one this is. */
  readonly email = computed(() => this.auth.currentUser()?.email ?? '');

  ngOnInit(): void {
    this.title.setTitle(
      `${this.translate.instant('OAUTH.TITLE')} · ${this.translate.instant('APP_TITLE')}`
    );
    if (this.browser.isFramed()) {
      this.framed.set(true);
      this.loading.set(false);
      return;
    }
    this.query = this.browser.query();
    this.load();
  }

  private load(): void {
    this.consent.describeAuthorization(this.query).subscribe({
      next: (summary) => {
        this.loadedFor = this.auth.currentUser()?.id ?? null;
        this.summary.set(summary);
        this.selectedIds.set(
          summary.publishers.length === 1 ? new Set([summary.publishers[0].id]) : new Set()
        );
        this.allPublishers.set(false);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.unavailable.set(true);
        } else {
          this.showError(err, 'OAUTH.ERRORS.LOAD_FAILED');
        }
        this.loading.set(false);
      },
    });
  }

  /** Sends the decision once, then leaves for the client's callback. */
  decide(allow: boolean): void {
    if (this.framed() || this.submitting() || (allow && !this.canAllow())) {
      return;
    }
    const signedIn = this.auth.currentUser()?.id ?? null;
    if (allow && this.loadedFor && signedIn && signedIn !== this.loadedFor) {
      // Another tab switched accounts: show this account's publishers and let the user choose again.
      this.error.set(this.translate.instant('OAUTH.ERRORS.ACCOUNT_CHANGED'));
      this.returnTo.set(null);
      this.load();
      return;
    }
    this.submitting.set(true);
    this.error.set('');
    this.returnTo.set(null);
    const scopes =
      allow && this.allowWrite() && this.writeRequested()
        ? [MCP_SCOPE_READ, MCP_SCOPE_WRITE]
        : [MCP_SCOPE_READ];
    this.consent
      .decideAuthorization({
        query: this.query,
        publisher_ids: allow && !this.allPublishers() ? [...this.selectedIds()] : [],
        all_publishers: allow && this.allPublishers(),
        scopes,
        allow,
      })
      .subscribe({
        // Buttons stay disabled while the browser leaves.
        next: ({ redirect_to }) => this.browser.assign(redirect_to),
        error: (err: unknown) => {
          this.showError(err, 'OAUTH.ERRORS.DECIDE_FAILED');
          this.submitting.set(false);
        },
      });
  }

  toggle(id: number, checked: boolean): void {
    const next = new Set(this.selectedIds());
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
    this.selectedIds.set(next);
  }

  /** "Not you?": signs out, and the next sign-in comes back to this same request. */
  switchAccount(): void {
    if (this.submitting()) {
      return;
    }
    this.submitting.set(true);
    this.auth.logout(`/oauth/authorize?${this.query}`).subscribe();
  }

  returnToClient(): void {
    const target = this.returnTo();
    if (target && !this.submitting()) {
      // Stays disabled while the browser leaves.
      this.submitting.set(true);
      this.browser.assign(target);
    }
  }

  private showError(err: unknown, fallbackKey: string): void {
    this.error.set(resolveApiErrorMessage(err, { fallbackKey }, this.translate));
    this.returnTo.set(errorRedirect(err));
  }
}
