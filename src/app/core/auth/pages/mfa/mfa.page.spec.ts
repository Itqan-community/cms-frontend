import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import {
  restorePasskeyEnvironment,
  setPasskeyClientEnvironmentSupported,
  snapshotPasskeyEnvironment,
  type PasskeyEnvironmentSnapshot,
} from '../../headless/passkey-test-env.helper';
import { AuthService } from '../../services/auth.service';
import { MfaPage } from './mfa.page';

describe('MfaPage', () => {
  let fixture: ComponentFixture<MfaPage>;
  let getWebauthnMfaOptions: jasmine.Spy;
  let postWebauthnMfa: jasmine.Spy;
  let applyHeadlessSuccess: jasmine.Spy;
  let mfaAuthenticate: jasmine.Spy;
  let passkeyEnvSnapshot: PasskeyEnvironmentSnapshot;

  beforeEach(async () => {
    passkeyEnvSnapshot = snapshotPasskeyEnvironment();
    setPasskeyClientEnvironmentSupported(false);
    getWebauthnMfaOptions = jasmine.createSpy('getWebauthnMfaOptions').and.returnValue(
      of({
        data: {
          request_options: {
            publicKey: {
              challenge: new Uint8Array([1, 2, 3]),
              rpId: 'localhost',
            },
          },
        },
      })
    );
    postWebauthnMfa = jasmine.createSpy('postWebauthnMfa');
    applyHeadlessSuccess = jasmine.createSpy('applyHeadlessSuccess').and.returnValue(of({}));
    mfaAuthenticate = jasmine.createSpy('mfaAuthenticate');

    await TestBed.configureTestingModule({
      imports: [MfaPage, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            headlessAuth: {
              getWebauthnMfaOptions,
              postWebauthnMfa,
              mfaAuthenticate,
            },
            applyHeadlessSuccess,
          },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: { get: () => null },
            },
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    restorePasskeyEnvironment(passkeyEnvSnapshot);
  });

  function createFixture(): MfaPage {
    fixture = TestBed.createComponent(MfaPage);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('auto-calls getWebauthnMfaOptions on init when passkey is supported', async () => {
    setPasskeyClientEnvironmentSupported(true);
    spyOn(navigator.credentials, 'get').and.resolveTo(null);
    getWebauthnMfaOptions.calls.reset();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [MfaPage, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            headlessAuth: {
              getWebauthnMfaOptions,
              postWebauthnMfa,
              mfaAuthenticate: jasmine.createSpy('mfaAuthenticate'),
            },
            applyHeadlessSuccess,
          },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: { get: () => null },
            },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(MfaPage);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(getWebauthnMfaOptions).toHaveBeenCalled();
  });

  it('returns to the consent page with its full query after the code is accepted', async () => {
    const consent =
      '/oauth/authorize?response_type=code&client_id=https:%2F%2Fclaude.ai%2Fx&state=a%26b';
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: { snapshot: { queryParamMap: convertToParamMap({ next: consent }) } },
    });
    mfaAuthenticate.and.returnValue(of({}));
    const page = createFixture();
    const navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);

    page.form.setValue({ code: '123456' });
    await page.onSubmit();

    expect(navigate).toHaveBeenCalledOnceWith(consent);
  });

  it('does not set error on auto-cancel when credentials.get returns null', async () => {
    setPasskeyClientEnvironmentSupported(true);
    spyOn(navigator.credentials, 'get').and.resolveTo(null);
    const page = createFixture();
    await fixture.whenStable();
    expect(page.errorMessage()).toBe('');
  });

  it('sets error on manual cancel when credentials.get returns null', async () => {
    setPasskeyClientEnvironmentSupported(true);
    const getCred = spyOn(navigator.credentials, 'get').and.resolveTo(null);
    const page = createFixture();
    await fixture.whenStable();
    expect(page.errorMessage()).toBe('');
    getCred.calls.reset();
    await page.onWebAuthn();
    expect(page.errorMessage().length).toBeGreaterThan(0);
  });

  it('silences user-cancelled DOMException on auto prompt', async () => {
    setPasskeyClientEnvironmentSupported(true);
    spyOn(navigator.credentials, 'get').and.rejectWith(
      new DOMException('not allowed', 'NotAllowedError')
    );
    const page = createFixture();
    await fixture.whenStable();
    expect(page.errorMessage()).toBe('');
  });
});
