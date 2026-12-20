import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { callerShowsErrors } from '../interceptors/caller-shows-errors.context';
import { SKIP_TENANT_HEADER } from '../interceptors/tenant-header.interceptor';

/** Reading a publisher's content, issue reports, access requests and usage. Always granted. */
export const MCP_SCOPE_READ = 'mcp:read';
/** Replying to issue reports and deciding access requests. Granted only when the user turns it on. */
export const MCP_SCOPE_WRITE = 'mcp:write';
/** Active connections a user may have; the backend refuses the next approval past this. */
export const MCP_MAX_CONNECTIONS = 10;

export interface McpPublisherChoice {
  id: number;
  name: string;
}

/** `GET /portal/mcp/authorize/`: what the consent page shows for one authorization request. */
export interface McpAuthorizationSummary {
  /** Verified host of the client's `client_id` URL; `null` for a client Itqan registered. */
  client_host: string | null;
  /** The name the client gave itself. Secondary to `client_host`. */
  client_name: string;
  preregistered: boolean;
  scopes: string[];
  publishers: McpPublisherChoice[];
  redirect_host: string;
  /** Staff reach every publisher, so "all" means all of Fanar for them. */
  is_staff: boolean;
}

export interface McpAuthorizationDecision {
  /** The authorization request's query string, exactly as the consent page got it. */
  query: string;
  /** Ignored when `all_publishers` is true; empty on a denial. */
  publisher_ids: number[];
  /** Live: includes publishers the user joins (or, for staff, that are created) later. */
  all_publishers: boolean;
  scopes: string[];
  allow: boolean;
}

export interface McpConnection {
  id: number;
  client_host: string | null;
  client_name: string;
  publishers: McpPublisherChoice[];
  all_publishers: boolean;
  scopes: string[];
  created_at: string;
  last_used_at: string | null;
}

/**
 * Consent and connected apps for MCP clients (Claude and others) connecting to Fanar.
 * These calls are about the signed-in user, not the selected publisher, so they go without
 * X-Tenant. Callers show their own error messages.
 */
@Injectable({ providedIn: 'root' })
export class McpConsentService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.ADMIN_API_BASE_URL}/mcp`;

  private context() {
    return callerShowsErrors().set(SKIP_TENANT_HEADER, true);
  }

  /** Validates the authorization request carried in `query` (the page's query string, unchanged). */
  describeAuthorization(query: string): Observable<McpAuthorizationSummary> {
    const suffix = query ? `?${query}` : '';
    return this.http.get<McpAuthorizationSummary>(`${this.baseUrl}/authorize/${suffix}`, {
      context: this.context(),
    });
  }

  /** Records the user's decision; the response says where to send the browser. */
  decideAuthorization(decision: McpAuthorizationDecision): Observable<{ redirect_to: string }> {
    return this.http.post<{ redirect_to: string }>(`${this.baseUrl}/authorize/`, decision, {
      context: this.context(),
    });
  }

  /** The user's active connections, newest first. */
  listConnections(): Observable<McpConnection[]> {
    return this.http.get<McpConnection[]>(`${this.baseUrl}/connections/`, {
      context: this.context(),
    });
  }

  revokeConnection(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/connections/${id}/`, {
      context: this.context(),
    });
  }
}
