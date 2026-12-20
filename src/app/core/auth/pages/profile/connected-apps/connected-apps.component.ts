import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, OnInit, output, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { catchError, EMPTY, firstValueFrom, tap } from 'rxjs';
import { BrowserLocation } from '../../../../services/browser-location.service';
import {
  McpConnection,
  McpConsentService,
  MCP_MAX_CONNECTIONS,
  MCP_SCOPE_READ,
  MCP_SCOPE_WRITE,
} from '../../../../services/mcp-consent.service';
import { resolveApiErrorMessage } from '../../../../../shared/utils/api-error-resolver.util';
import { escapeHtml } from '../../../../../shared/utils/escape-html.util';

/** Scope → the plain words the consent page used for it. */
const SCOPE_LABEL_KEYS: Record<string, string> = {
  [MCP_SCOPE_READ]: 'OAUTH.SCOPES.READ',
  [MCP_SCOPE_WRITE]: 'OAUTH.SCOPES.WRITE',
};

/** The profile's list of apps (Claude, …) connected to Fanar, each revocable. */
@Component({
  standalone: true,
  selector: 'app-connected-apps',
  imports: [
    DatePipe,
    TranslatePipe,
    NzAlertModule,
    NzButtonModule,
    NzModalModule,
    NzSkeletonModule,
  ],
  templateUrl: './connected-apps.component.html',
  styleUrls: ['./connected-apps.component.less'],
})
export class ConnectedAppsComponent implements OnInit {
  private readonly consent = inject(McpConsentService);
  private readonly modal = inject(NzModalService);
  private readonly message = inject(NzMessageService);
  private readonly translate = inject(TranslateService);

  readonly maxConnections = MCP_MAX_CONNECTIONS;
  /** Inside another site's frame, revoking could be clickjacked: the action is hidden. */
  readonly framed = inject(BrowserLocation).isFramed();
  readonly connections = signal<McpConnection[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal('');
  /** False once the backend says MCP is switched off (404). */
  readonly available = signal(true);
  /** Emitted with `available` turning false, so the profile hides the whole section. */
  readonly unavailable = output<void>();

  ngOnInit(): void {
    this.consent.listConnections().subscribe({
      next: (rows) => {
        this.connections.set(rows);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.available.set(false);
          this.loading.set(false);
          this.unavailable.emit();
          return;
        }
        this.loadError.set(
          resolveApiErrorMessage(
            err,
            { fallbackKey: 'PROFILE.CONNECTED_APPS.LOAD_ERROR' },
            this.translate
          )
        );
        this.loading.set(false);
      },
    });
  }

  scopeLabelKeys(scopes: string[]): string[] {
    return scopes.map((s) => SCOPE_LABEL_KEYS[s]).filter((key): key is string => !!key);
  }

  confirmRevoke(connection: McpConnection): void {
    if (this.framed) {
      return;
    }
    // ng-zorro renders string titles and content as HTML; the names come from others (an app's
    // metadata document, a publisher), so they go in as text.
    this.modal.confirm({
      nzTitle: this.translate.instant('PROFILE.CONNECTED_APPS.REVOKE_TITLE', {
        app: escapeHtml(connection.client_host ?? connection.client_name),
      }),
      nzContent: this.translate.instant('PROFILE.CONNECTED_APPS.REVOKE_BODY', {
        publisher: escapeHtml(this.publisherNames(connection)),
      }),
      nzOkText: this.translate.instant('PROFILE.CONNECTED_APPS.REVOKE_OK'),
      nzOkType: 'primary',
      nzOkDanger: true,
      nzCancelText: this.translate.instant('PROFILE.CONNECTED_APPS.REVOKE_CANCEL'),
      nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
      nzOnOk: () => this.revoke(connection),
    });
  }

  /** Resolves when done, so the dialog's OK button spins until then. */
  /** Smallest stand-in until the connected-apps page lists publishers one by one. */
  publisherNames(connection: McpConnection): string {
    return connection.all_publishers
      ? this.translate.instant('OAUTH.ALL_PUBLISHERS')
      : connection.publishers.map((p) => p.name).join(', ');
  }

  private revoke(connection: McpConnection): Promise<void> {
    const revoked = this.consent.revokeConnection(connection.id).pipe(
      tap(() => {
        this.removeRow(connection.id);
        this.message.success(this.translate.instant('PROFILE.CONNECTED_APPS.REVOKED'));
      }),
      catchError((err: unknown) => {
        this.message.error(
          resolveApiErrorMessage(
            err,
            { fallbackKey: 'PROFILE.CONNECTED_APPS.REVOKE_ERROR' },
            this.translate
          )
        );
        // Already gone (revoked elsewhere or expired): the row no longer matches anything.
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.removeRow(connection.id);
        }
        return EMPTY;
      })
    );
    return firstValueFrom(revoked, { defaultValue: undefined });
  }

  private removeRow(id: number): void {
    this.connections.update((rows) => rows.filter((row) => row.id !== id));
  }
}
