import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CanActivateFn, Route, Router, UrlTree } from '@angular/router';
import { firstValueFrom, isObservable } from 'rxjs';
import { AuthService } from '../../../core/auth/services/auth.service';
import { PORTAL_PERMISSIONS } from '../constants/portal-permission.constants';
import { AdminAuthService } from '../services/admin-auth.service';
import { issueRoutes } from './issues.routes';

describe('issueRoutes', () => {
  const unauthorized = { toString: () => '/unauthorized' } as unknown as UrlTree;
  const child = (path: string): Route => issueRoutes[0].children!.find((r) => r.path === path)!;

  async function activate(path: string, codes: string[]): Promise<boolean | UrlTree> {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AdminAuthService,
          useValue: {
            hasAnyPermission: (required: string[]) => required.some((c) => codes.includes(c)),
            hasAllPermissions: (required: string[]) => required.every((c) => codes.includes(c)),
          },
        },
        { provide: AuthService, useValue: { authReady: signal(true) } },
        { provide: Router, useValue: { createUrlTree: () => unauthorized } },
      ],
    });
    const guards = (child(path).canActivate ?? []) as CanActivateFn[];
    for (const guard of guards) {
      const result = TestBed.runInInjectionContext(() => guard(null as never, null as never));
      const value = isObservable(result) ? await firstValueFrom(result) : await result;
      if (value !== true) {
        return value as boolean | UrlTree;
      }
    }
    return true;
  }

  it('opens the list to users who can view issue reports', async () => {
    expect(await activate('', [PORTAL_PERMISSIONS.PORTAL_VIEW_ISSUE_REPORTS])).toBeTrue();
  });

  it('sends everyone else from the list to /unauthorized', async () => {
    expect(await activate('', [PORTAL_PERMISSIONS.PORTAL_READ_RECITATION])).toBe(unauthorized);
  });

  it('leaves a report page open, so a reporter reaches their own report', async () => {
    expect(await activate(':id', [])).toBeTrue();
  });
});
