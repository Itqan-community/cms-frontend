import { Routes } from '@angular/router';

export const oauthRoutes: Routes = [
  {
    // The backend's `/o/authorize/` sends apps connecting to Fanar here (MCP_CONSENT_URL).
    path: 'authorize',
    loadComponent: () =>
      import('./authorize/oauth-authorize.component').then((m) => m.OAuthAuthorizeComponent),
    data: { hideHeader: true, fullWidth: true },
  },
];
