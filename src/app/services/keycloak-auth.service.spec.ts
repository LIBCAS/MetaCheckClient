import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type Keycloak from 'keycloak-js';
import { KEYCLOAK_FACTORY, KeycloakAuthService } from './keycloak-auth.service';
import { METACHECK_API_BASE_URL } from './metacheck-api.service';

describe('KeycloakAuthService', () => {
  let auth: KeycloakAuthService;
  let http: HttpTestingController;
  let client: Keycloak;
  const init = vi.fn();
  const refresh = vi.fn();
  const factory = vi.fn();

  beforeEach(() => {
    init.mockReset().mockResolvedValue(true);
    refresh.mockReset().mockResolvedValue(false);
    client = { authenticated: true, token: 'access-token', subject: 'subject',
      tokenParsed: { preferred_username: 'tester' }, init, updateToken: refresh,
      login: vi.fn().mockResolvedValue(undefined), clearToken: vi.fn(),
    } as unknown as Keycloak;
    factory.mockReset().mockResolvedValue(client);
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: METACHECK_API_BASE_URL, useValue: '/metacheck/rest/v1' },
      { provide: KEYCLOAK_FACTORY, useValue: factory },
    ] });
    auth = TestBed.inject(KeycloakAuthService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  async function initialize(mode = 'keycloak') {
    const pending = auth.initialize();
    http.expectOne(new URL('/metacheck/auth/config', document.baseURI).href).flush({
      mode, issuer: 'https://sso.example.org/realms/proarc', clientId: 'proarcClient',
    });
    await pending;
  }

  it('uses the server realm and public client with Code + PKCE, preserving the current route', async () => {
    const first = auth.initialize();
    expect(auth.initialize()).toBe(first);
    http.expectOne(new URL('/metacheck/auth/config', document.baseURI).href).flush({
      mode: 'keycloak', issuer: 'https://sso.example.org/realms/proarc', clientId: 'proarcClient',
    });
    await first;
    expect(factory).toHaveBeenCalledWith({url: 'https://sso.example.org', realm: 'proarc', clientId: 'proarcClient'});
    expect(init).toHaveBeenCalledWith(expect.objectContaining({onLoad: 'check-sso', flow: 'standard', pkceMethod: 'S256', scope: 'openid profile email'}));
    expect(auth.authenticated()).toBe(true);
    expect(auth.username()).toBe('tester');
  });

  it('fails closed on unavailable or unsupported authentication configuration', async () => {
    await initialize('proarc');
    expect(auth.status()).toBe('error');
    expect(factory).not.toHaveBeenCalled();
  });

  it('reads identity and role claims, refreshes them and clears the profile on logout', async () => {
    client.idTokenParsed = { name: 'Test User', given_name: 'Test', family_name: 'User',
      email: 'tester@example.org', email_verified: true };
    client.tokenParsed = { preferred_username: 'tester', realm_access: { roles: ['editor', 'editor'] },
      resource_access: { metacheck: { roles: ['reviewer'] } } };
    await initialize();
    expect(auth.displayName()).toBe('Test User');
    expect(auth.profile()).toEqual({ name: 'Test User', firstName: 'Test', lastName: 'User',
      email: 'tester@example.org', emailVerified: true, subject: 'subject', realmRoles: ['editor'],
      clientRoles: [{ client: 'metacheck', roles: ['reviewer'] }] });
    client.idTokenParsed['name'] = 'Updated User';
    client.onAuthRefreshSuccess?.();
    expect(auth.displayName()).toBe('Updated User');
    client.onAuthLogout?.();
    expect(auth.profile()).toBeNull();
    expect(auth.displayName()).toBe('');
  });

  it('falls back to the username when optional profile claims are missing', async () => {
    await initialize();
    expect(auth.displayName()).toBe('tester');
    expect(auth.profile()?.emailVerified).toBeNull();
    expect(auth.profile()?.realmRoles).toEqual([]);
  });

  it('opens the Keycloak password action and returns to the current route', async () => {
    await initialize();
    await auth.changePassword();
    expect(client.login).toHaveBeenCalledWith({ action: 'UPDATE_PASSWORD',
      redirectUri: window.location.origin + window.location.pathname + window.location.search });
    const error = new Error('SSO unavailable');
    vi.mocked(client.login).mockRejectedValue(error);
    await expect(auth.changePassword()).rejects.toBe(error);
    expect(auth.authenticated()).toBe(true);
  });

  it('does not open a password action without an authenticated session', async () => {
    init.mockResolvedValue(false);
    await initialize();
    await expect(auth.changePassword()).rejects.toThrow('Keycloak login required');
    expect(client.login).not.toHaveBeenCalled();
    expect(auth.profile()).toBeNull();
  });

  it('shows sign-in for an anonymous SSO session', async () => {
    init.mockResolvedValue(false);
    await initialize();
    expect(auth.status()).toBe('anonymous');
    await auth.login();
    expect(client.login).toHaveBeenCalledWith(expect.objectContaining({redirectUri: expect.any(String)}));
    await expect(auth.accessToken()).rejects.toThrow('Keycloak login required');
  });

  it('shares a refresh between concurrent requests and clears identity when refresh fails', async () => {
    await initialize();
    let finish!: (value: boolean) => void;
    refresh.mockReturnValue(new Promise<boolean>(resolve => { finish = resolve; }));
    const first = auth.accessToken();
    const second = auth.accessToken();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith(30);
    finish(true);
    expect(await Promise.all([first, second])).toEqual(['access-token', 'access-token']);
    refresh.mockRejectedValue(new Error('Session expired'));
    await expect(auth.accessToken()).rejects.toThrow('Session expired');
    expect(auth.authenticated()).toBe(false);
    expect(client.clearToken).toHaveBeenCalled();
  });

  it('limits tokens to the exact API origin and path and detects shared logout', async () => {
    await initialize();
    expect(auth.isApiUrl('/metacheck/rest/v1/batch')).toBe(true);
    expect(auth.isApiUrl('/metacheck/rest/v10/batch')).toBe(false);
    expect(auth.isApiUrl('https://attacker.example/metacheck/rest/v1/batch')).toBe(false);
    expect(auth.isApiUrl('/assets/i18n/cs.json')).toBe(false);
    expect(auth.isPublicApiUrl('/metacheck/rest/v1/application/clientConfig')).toBe(false);
    expect(auth.isPublicApiUrl('/metacheck/rest/v1/application?probe=1')).toBe(true);
    client.onAuthLogout?.();
    expect(auth.authenticated()).toBe(false);
    expect(auth.username()).toBe('');
  });
});
