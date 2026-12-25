import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AuthService } from '../../../core/auth/services/auth.service';
import { UserActionsComponent } from './user-actions.component';

describe('UserActionsComponent', () => {
  it('opens the developer dashboard from the avatar', async () => {
    await TestBed.configureTestingModule({
      imports: [UserActionsComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { isAuthenticated: () => true, currentUser: signal({ name: 'Abdullah' }) },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(UserActionsComponent);
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector(
      '.user-actions__avatar-link'
    ) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/account');
  });
});
