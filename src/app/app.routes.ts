import { Routes } from '@angular/router';
import { accountAuthRoutes } from './core/auth/account.routes';
import { authGuard } from './core/auth/guards/auth.guard';
import { publisherHostGuard } from './core/guards/publisher-host.guard';
import { portalAccessGuard } from './features/admin/guards/portal-access.guard';
import { afterTenantSwitchGuard } from './features/admin/guards/after-tenant-switch.guard';
import { permissionGuard } from './features/admin/guards/permission.guard';
import { tenantReadyGuard } from './features/admin/guards/tenant-ready.guard';
import { PORTAL_PERMISSIONS } from './features/admin/constants/portal-permission.constants';

export const routes: Routes = [
  // The landing pages (B9). Publisher hosts keep their gallery as the home page.
  {
    path: '',
    pathMatch: 'full',
    canActivate: [publisherHostGuard],
    loadComponent: () =>
      import('./features/landing/pages/entry/entry.page').then((m) => m.EntryPage),
    data: { fullWidth: true },
  },
  {
    path: 'for-publishers',
    canActivate: [publisherHostGuard],
    loadComponent: () =>
      import('./features/landing/pages/for-publishers/for-publishers.page').then(
        (m) => m.ForPublishersPage
      ),
    data: { fullWidth: true },
  },
  {
    path: 'for-developers',
    canActivate: [publisherHostGuard],
    loadComponent: () =>
      import('./features/landing/pages/for-developers/for-developers.page').then(
        (m) => m.ForDevelopersPage
      ),
    data: { fullWidth: true },
  },
  {
    path: 'gallery',
    loadComponent: () =>
      import('./features/gallery/pages/gallery/gallery.page').then((m) => m.GalleryPage),
  },
  {
    path: 'admin',
    loadComponent: () =>
      import('./features/admin/layout/admin-layout.component').then((m) => m.AdminLayoutComponent),
    canActivate: [authGuard, portalAccessGuard, tenantReadyGuard],
    data: { hideHeader: true, fullWidth: true },
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('./features/admin/pages/admin-home/admin-home.component').then(
            (m) => m.AdminHomeComponent
          ),
      },
      {
        path: 'publishers',
        canActivate: [permissionGuard({ permissions: [PORTAL_PERMISSIONS.PORTAL_READ_PUBLISHER] })],
        loadChildren: () =>
          import('./features/admin/publishers/publishers.routes').then((m) => m.publishersRoutes),
      },
      {
        path: 'profile',
        redirectTo: '',
        pathMatch: 'full',
      },
      {
        path: 'text-assets',
        loadChildren: () =>
          import('./features/admin/text-assets/text-assets.routes').then((m) => m.textAssetRoutes),
      },
      // Old bookmarks: the list filtered by the kind the page used to show.
      { path: 'tafsirs', redirectTo: '/admin/text-assets?tag=tafsir', pathMatch: 'full' },
      { path: 'translations', redirectTo: '/admin/text-assets?tag=translation', pathMatch: 'full' },
      { path: 'tafsirs/:slug', redirectTo: 'text-assets/:slug' },
      { path: 'translations/:slug', redirectTo: 'text-assets/:slug' },
      {
        path: 'mushafs',
        loadChildren: () =>
          import('./features/admin/mushafs/mushafs.routes').then((m) => m.mushafRoutes),
      },
      {
        path: 'fonts',
        loadChildren: () => import('./features/admin/fonts/fonts.routes').then((m) => m.fontRoutes),
      },
      // Programs portal hidden until backend API is ready.
      // {
      //   path: 'programs',
      //   loadChildren: () =>
      //     import('./features/admin/programs/programs.routes').then((m) => m.programRoutes),
      // },
      {
        path: 'recitations',
        loadChildren: () =>
          import('./features/admin/recitations/recitations.routes').then((m) => m.recitationRoutes),
      },
      {
        path: 'reciters',
        loadChildren: () =>
          import('./features/admin/reciters/reciters.routes').then((m) => m.reciterRoutes),
      },
      {
        path: 'usage',
        loadChildren: () =>
          import('./features/admin/usage/usage.routes').then((m) => m.usageRoutes),
      },
      {
        path: 'issues',
        loadChildren: () =>
          import('./features/admin/issues/issues.routes').then((m) => m.issueRoutes),
      },
      {
        path: 'members',
        loadChildren: () =>
          import('./features/admin/members/members.routes').then((m) => m.membersRoutes),
      },
      {
        path: 'roles',
        loadChildren: () =>
          import('./features/admin/roles/roles.routes').then((m) => m.rolesRoutes),
      },
      {
        path: 'shelves',
        canActivate: [permissionGuard({ permissions: [PORTAL_PERMISSIONS.PORTAL_MANAGE_SHELVES] })],
        loadChildren: () =>
          import('./features/admin/shelves/shelves.routes').then((m) => m.shelvesRoutes),
      },
      {
        path: 'access-requests',
        loadChildren: () =>
          import('./features/admin/access-requests/access-requests.routes').then(
            (m) => m.accessRequestsRoutes
          ),
      },
      {
        path: '',
        loadChildren: () => import('./features/admin/admin.routes').then((m) => m.adminRoutes),
      },
    ],
  },

  {
    path: 'gallery/asset/:id',
    loadComponent: () =>
      import('./features/gallery/pages/asset-details/asset-details.page').then(
        (m) => m.AssetDetailsPage
      ),
  },

  ...accountAuthRoutes,

  {
    path: 'oauth',
    canActivate: [authGuard],
    loadChildren: () => import('./features/oauth/oauth.routes').then((m) => m.oauthRoutes),
  },

  {
    path: 'portal/invitations/accept',
    loadComponent: () =>
      import('./features/admin/members/pages/accept-invitation/accept-invitation.page').then(
        (m) => m.AcceptInvitationPage
      ),
    data: { hideHeader: true },
  },

  /** `HEADLESS_FRONTEND_URLS.account_confirm_email` (django-allauth) */
  {
    path: 'accounts',
    children: [
      {
        path: 'confirm-email/:key',
        loadComponent: () =>
          import('./core/auth/pages/verify-email/verify-email.page').then((m) => m.VerifyEmailPage),
        data: { hideHeader: true, beHeadlessPath: 'account_confirm_email' },
      },
      {
        path: 'confirm-email/:key/',
        pathMatch: 'full',
        loadComponent: () =>
          import('./core/auth/pages/verify-email/verify-email.page').then((m) => m.VerifyEmailPage),
        data: { hideHeader: true, beHeadlessPath: 'account_confirm_email' },
      },
    ],
  },
  {
    path: 'unauthorized',
    canActivate: [afterTenantSwitchGuard],
    loadComponent: () =>
      import('./features/error/pages/unautorized/unauthorized.page').then(
        (m) => m.UnauthorizedPage
      ),
    data: { hideHeader: true },
  },
  {
    path: 'complete-profile',
    loadComponent: () =>
      import('./core/auth/pages/complete-profile/complete-profile.page').then(
        (m) => m.CompleteProfilePage
      ),
    canActivate: [authGuard],
    data: { hideHeader: true },
  },
  // The content standards page was removed (B26); old links land on the catalog.
  { path: 'content-standards', redirectTo: '/gallery', pathMatch: 'full' },
  {
    path: 'publishers',
    loadComponent: () =>
      import('./features/publishers/pages/publishers/publishers.page').then(
        (m) => m.PublishersPage
      ),
    canActivate: [publisherHostGuard], // Restrict access for publisher hosts
  },
  {
    path: 'publisher/:id',
    loadComponent: () =>
      import('./features/publishers/pages/publisher-details/publisher-details.page').then(
        (m) => m.PublisherDetailsPage
      ),
    canActivate: [publisherHostGuard], // Restrict access for publisher hosts
  },
  {
    path: 'reciters',
    loadComponent: () =>
      import('./features/reciters/pages/reciters/reciters.page').then((m) => m.RecitersPage),
  },
  {
    path: 'reciters/:slug',
    loadComponent: () =>
      import('./features/reciters/pages/reciter-details/reciter-details.page').then(
        (m) => m.ReciterDetailsPage
      ),
  },
  {
    path: 'license/:id',
    loadComponent: () =>
      import('./features/license/pages/license-details/license-details.page').then(
        (m) => m.LicenseDetailsPage
      ),
  },
  // Mushaf reader temporarily hidden — restore by uncommenting.
  // {
  //   path: 'mushaf',
  //   loadChildren: () => import('./features/mushaf/mushaf.routes').then((m) => m.mushafRoutes),
  // },

  { path: '**', redirectTo: 'gallery' },
];
