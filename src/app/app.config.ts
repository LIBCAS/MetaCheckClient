import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter } from '@angular/router';
import {
  provideMissingTranslationHandler,
  provideTranslateService,
} from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';

import { routes } from './app.routes';
import { bearerInterceptor } from './services/bearer.interceptor';
import { MetacheckMissingTranslationHandler } from './i18n/metacheck-missing-translation.handler';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withFetch(), withInterceptors([bearerInterceptor])),
    provideTranslateService({
      fallbackLang: 'cs',
      lang: 'cs',
      missingTranslationHandler: provideMissingTranslationHandler(MetacheckMissingTranslationHandler),
    }),
    provideTranslateHttpLoader({
      prefix: 'assets/i18n/',
      suffix: '.json',
    }),
    provideAnimationsAsync(),
  ],
};
