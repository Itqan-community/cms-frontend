import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideRouter, Router, withInMemoryScrolling } from '@angular/router';
import * as Sentry from '@sentry/angular';
import { environment } from '../environments/environment';

import { routes } from './app.routes';
import { ar_EG, provideNzI18n } from 'ng-zorro-antd/i18n';
import { appLucideIconsProvider } from './icons/provide-app-lucide-icons';
import { registerLocaleData } from '@angular/common';
import ar from '@angular/common/locales/ar';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { headersInterceptor } from './core/interceptors/global.interceptor';
import { authErrorInterceptor } from './core/interceptors/auth-error.interceptor';
import { errorInterceptor } from './core/interceptors/error.interceptor';
import { credentialsInterceptor } from './core/interceptors/credentials.interceptor';
import { csrfResponseInterceptor } from './core/interceptors/csrf-response.interceptor';
import { appSessionTokenInterceptor } from './core/interceptors/app-session-token.interceptor';
import { tenantHeaderInterceptor } from './core/interceptors/tenant-header.interceptor';
import { AuthService } from './core/auth/services/auth.service';
import { initializeAppTranslations } from './core/i18n/translate-app.initializer';
import { createAppSentryErrorHandler } from './core/sentry/sentry-error-handler';
import { playOneMediaAtATime } from './core/utils/single-media-playback';
registerLocaleData(ar);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    // anchorScrolling: the landing pages link to their own sections (routerLink + fragment).
    provideRouter(routes, withInMemoryScrolling({ anchorScrolling: 'enabled' })),
    ...(environment.sentryDsn
      ? [
          {
            provide: ErrorHandler,
            useFactory: createAppSentryErrorHandler,
          },
          {
            provide: Sentry.TraceService,
            deps: [Router],
          },
          provideAppInitializer(() => {
            inject(Sentry.TraceService);
          }),
        ]
      : []),
    provideNzI18n(ar_EG),
    appLucideIconsProvider,
    provideAnimationsAsync(),
    provideHttpClient(
      withInterceptors([
        credentialsInterceptor,
        csrfResponseInterceptor,
        appSessionTokenInterceptor,
        tenantHeaderInterceptor,
        headersInterceptor,
        authErrorInterceptor,
        errorInterceptor,
      ])
    ),
    provideAppInitializer(() => initializeAppTranslations()),
    // Fire-and-forget: public pages paint immediately; protected routes wait on authReady.
    provideAppInitializer(() => {
      void inject(AuthService).bootstrapOnce();
    }),
    // Starting any audio/video pauses the others, on every page.
    provideAppInitializer(() => {
      playOneMediaAtATime(document);
    }),
    // ngx-translate setup
    provideTranslateService({
      loader: provideTranslateHttpLoader({
        prefix: '/i18n/',
        suffix: '.json',
        useHttpBackend: true,
      }),
      fallbackLang: 'ar',
    }),
  ],
};
