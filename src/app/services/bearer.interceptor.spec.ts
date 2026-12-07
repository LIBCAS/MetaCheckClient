import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { bearerInterceptor } from './bearer.interceptor';
import { KeycloakAuthService } from './keycloak-auth.service';

describe('bearerInterceptor', () => {
  let http: HttpTestingController;
  let client: HttpClient;
  const auth = { isApiUrl: (url: string) => url.startsWith('/api/rest/v1/'),
    isPublicApiUrl: (url: string) => url === '/api/rest/v1/application',
    accessToken: vi.fn(), clear: vi.fn(), denyAccess: vi.fn() };
  beforeEach(() => {
    auth.accessToken.mockReset().mockResolvedValue('token');
    auth.clear.mockReset(); auth.denyAccess.mockReset();
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(withInterceptors([bearerInterceptor])), provideHttpClientTesting(),
      { provide: KeycloakAuthService, useValue: auth },
    ] });
    http = TestBed.inject(HttpTestingController); client = TestBed.inject(HttpClient);
  });
  afterEach(() => http.verify());

  it('sends a fresh bearer for protected requests and does not send cookies', async () => {
    client.get('/api/rest/v1/batch').subscribe();
    await Promise.resolve();
    const request = http.expectOne('/api/rest/v1/batch');
    expect(request.request.headers.get('Authorization')).toBe('Bearer token');
    expect(request.request.withCredentials).toBe(false);
    request.flush([]);
  });

  it('loads public application info and translations without requiring a session', () => {
    client.get('/api/rest/v1/application', {headers: {Authorization:'Bearer stale'}}).subscribe();
    const info = http.expectOne('/api/rest/v1/application');
    expect(info.request.headers.has('Authorization')).toBe(false); info.flush({});
    client.get('/assets/i18n/cs.json').subscribe();
    const asset = http.expectOne('/assets/i18n/cs.json');
    expect(asset.request.headers.has('Authorization')).toBe(false); asset.flush({});
    expect(auth.accessToken).not.toHaveBeenCalled();
  });

  it('never sends bearer tokens to external services', () => {
    client.get('https://other.example/data').subscribe();
    const request = http.expectOne('https://other.example/data');
    expect(request.request.headers.has('Authorization')).toBe(false); request.flush({});
    expect(auth.accessToken).not.toHaveBeenCalled();
  });

  for (const status of [401, 403, 503]) {
    it('does not replay writes after HTTP ' + status, async () => {
      client.post('/api/rest/v1/batch', {}).subscribe({error: () => {}});
      await Promise.resolve();
      http.expectOne('/api/rest/v1/batch').flush({}, { status, statusText:'Denied' });
      http.expectNone('/api/rest/v1/batch');
      expect(auth.accessToken).toHaveBeenCalledTimes(1);
      expect(auth.clear).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
      expect(auth.denyAccess).toHaveBeenCalledTimes(status === 403 ? 1 : 0);
    });
  }
});
