import { Routes } from '@angular/router';
import { PORTAL_PERMISSIONS } from '../constants/portal-permission.constants';
import { permissionGuard } from '../guards/permission.guard';
import { IssuesLayoutComponent } from './issues-layout.component';

/**
 * Issue reports. The list needs PORTAL_VIEW_ISSUE_REPORTS. A report's page, the form and its edit
 * stay open to every portal user: a reporter opens, edits and deletes their own report whatever
 * their role, and the backend decides which reports each user sees (404 otherwise).
 */
export const issueRoutes: Routes = [
  {
    path: '',
    component: IssuesLayoutComponent,
    children: [
      {
        path: '',
        canActivate: [
          permissionGuard({ permissions: [PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS] }),
        ],
        loadComponent: () =>
          import('./components/issues-list/issues-list.component').then(
            (m) => m.IssuesListComponent
          ),
      },
      {
        path: 'create',
        loadComponent: () =>
          import('./components/issue-form/issue-form.component').then((m) => m.IssueFormComponent),
      },
      {
        path: ':id/edit',
        loadComponent: () =>
          import('./components/issue-form/issue-form.component').then((m) => m.IssueFormComponent),
      },
      {
        path: ':id',
        loadComponent: () =>
          import('./components/issue-detail/issue-detail.component').then(
            (m) => m.IssueDetailComponent
          ),
      },
    ],
  },
];
