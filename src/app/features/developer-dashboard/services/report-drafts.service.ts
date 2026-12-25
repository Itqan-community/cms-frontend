import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/services/auth.service';

/**
 * Unsent report replies, kept for the browser tab's life so leaving a report (Back to the list,
 * another page) and coming back keeps what was typed. Scoped to the signed-in account, so a
 * different account on the same tab never sees them.
 */
@Injectable({ providedIn: 'root' })
export class ReportDraftsService {
  private readonly auth = inject(AuthService);
  private readonly drafts = new Map<string, string>();

  get(reportId: number): string {
    return this.drafts.get(this.key(reportId)) ?? '';
  }

  set(reportId: number, text: string): void {
    if (text) {
      this.drafts.set(this.key(reportId), text);
    } else {
      this.drafts.delete(this.key(reportId));
    }
  }

  /** Whose drafts are read now: capture it when a reply is sent, to clear that account's draft. */
  owner(): string {
    return `${this.auth.currentUser()?.id ?? ''}`;
  }

  /** Forget a draft; `owner` defaults to the signed-in account. */
  clear(reportId: number, owner = this.owner()): void {
    this.drafts.delete(this.key(reportId, owner));
  }

  private key(reportId: number, owner = this.owner()): string {
    return `${owner}:${reportId}`;
  }
}
