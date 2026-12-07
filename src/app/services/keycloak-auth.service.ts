import { HttpBackend, HttpClient } from '@angular/common/http';
import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type Keycloak from 'keycloak-js';
import type { KeycloakConfig } from 'keycloak-js';
import { METACHECK_API_BASE_URL } from './metacheck-api.service';

export const KEYCLOAK_FACTORY = new InjectionToken<(config: KeycloakConfig) => Promise<Keycloak>>('KEYCLOAK_FACTORY', {
  providedIn: 'root',
  factory: () => async config => {
    const { default: Client } = await import('keycloak-js');
    return new Client(config);
  },
});

export interface AccountProfile {
  readonly name: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly emailVerified: boolean | null;
  readonly subject: string;
  readonly realmRoles: readonly string[];
  readonly clientRoles: readonly { client: string; roles: readonly string[] }[];
}

@Injectable({ providedIn: 'root' })
export class KeycloakAuthService {
  private readonly backend = inject(HttpBackend);
  private readonly factory = inject(KEYCLOAK_FACTORY);
  private readonly apiUrl = new URL(inject(METACHECK_API_BASE_URL).replace(/\/$/, '') + '/', document.baseURI);
  private client?: Keycloak;
  private initialization?: Promise<void>;
  private refreshing?: Promise<void>;
  readonly status = signal<'initializing' | 'anonymous' | 'authenticated' | 'error'>('initializing');
  readonly authenticated = computed(() => this.status() === 'authenticated');
  readonly username = signal('');
  readonly profile = signal<AccountProfile | null>(null);
  readonly displayName = computed(() => this.profile()?.name || this.username());
  readonly problem = signal<'unavailable' | 'forbidden' | null>(null);

  initialize(): Promise<void> {
    return this.initialization ??= this.initializeOnce();
  }

  private async initializeOnce(): Promise<void> {
    try {
      // Bypass the bearer interceptor during bootstrap.
      const http = new HttpClient(this.backend);
      const config = await firstValueFrom(http.get<{ mode: string; issuer: string; clientId: string }>(
        new URL('../../auth/config', this.apiUrl).href));
      if (config.mode !== 'keycloak' || !config.clientId?.trim()) throw new Error('Invalid authentication mode');
      const issuer = new URL(config.issuer);
      const marker = issuer.pathname.lastIndexOf('/realms/');
      if (marker < 0 || !issuer.pathname.slice(marker + 8) || issuer.search || issuer.hash
          || issuer.username || issuer.password || (issuer.protocol !== 'https:'
          && !(issuer.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(issuer.hostname)))) {
        throw new Error('Invalid Keycloak issuer');
      }
      this.client = await this.factory({ url: issuer.origin + issuer.pathname.slice(0, marker),
        realm: decodeURIComponent(issuer.pathname.slice(marker + 8)), clientId: config.clientId });
      this.client.onAuthLogout = () => this.setAnonymous();
      this.client.onAuthRefreshSuccess = () => this.updateProfile();
      this.client.onAuthRefreshError = () => this.clear();
      this.client.onTokenExpired = () => { void this.accessToken().catch(() => this.clear()); };
      const authenticated = await this.client.init({ onLoad: 'check-sso', flow: 'standard',
        pkceMethod: 'S256', scope: 'openid profile email', redirectUri: this.redirectUri() });
      this.status.set(authenticated ? 'authenticated' : 'anonymous');
      if (authenticated) this.updateProfile();
    } catch {
      this.problem.set('unavailable');
      this.status.set('error');
    }
  }

  isApiUrl(value: string): boolean {
    const url = new URL(value, document.baseURI);
    return url.origin === this.apiUrl.origin && url.pathname.startsWith(this.apiUrl.pathname);
  }

  isPublicApiUrl(value: string): boolean {
    const url = new URL(value, document.baseURI);
    return this.isApiUrl(value) && [this.apiUrl.pathname + 'application', this.apiUrl.pathname + 'application/'].includes(url.pathname);
  }

  async accessToken(): Promise<string> {
    const client = this.client;
    if (!client?.authenticated || !this.authenticated()) throw new Error('Keycloak login required');
    this.refreshing ??= client.updateToken(30).then(() => {}).catch(error => {
      this.clear();
      throw error;
    }).finally(() => { this.refreshing = undefined; });
    await this.refreshing;
    if (!client.token || !this.authenticated()) throw new Error('Keycloak login required');
    return client.token;
  }

  async login(): Promise<void> {
    try {
      if (!this.client) throw new Error('Keycloak unavailable');
      await this.client.login({ redirectUri: this.redirectUri() });
    } catch {
      this.problem.set('unavailable');
    }
  }

  async logout(): Promise<void> {
    if (!this.client) return;
    // Capture id_token_hint before clearing local tokens, as in ProArc.
    const url = this.client.createLogoutUrl({ redirectUri: new URL('.', document.baseURI).href });
    this.clear();
    window.location.assign(url);
  }

  async changePassword(): Promise<void> {
    if (!this.client || !this.authenticated()) throw new Error('Keycloak login required');
    await this.client.login({ action: 'UPDATE_PASSWORD', redirectUri: this.redirectUri() });
  }

  clear(): void {
    this.client?.clearToken();
    this.setAnonymous();
  }

  denyAccess(): void {
    this.problem.set('forbidden');
    this.clear();
  }

  retry(): void { window.location.reload(); }

  private setAnonymous(): void {
    this.status.set('anonymous');
    this.username.set('');
    this.profile.set(null);
  }

  private updateProfile(): void {
    if (!this.authenticated() || !this.client) return;
    const client = this.client;
    const claim = (key: string): unknown => client.idTokenParsed?.[key] ?? client.tokenParsed?.[key];
    const text = (key: string): string => {
      const value = claim(key);
      return typeof value === 'string' ? value.trim() : '';
    };
    const firstName = text('given_name');
    const lastName = text('family_name');
    const emailVerified = claim('email_verified');
    this.username.set(text('preferred_username') || client.subject || '');
    this.profile.set({
      name: text('name') || [firstName, lastName].filter(Boolean).join(' '),
      firstName,
      lastName,
      email: text('email'),
      emailVerified: typeof emailVerified === 'boolean' ? emailVerified : null,
      subject: client.subject ?? text('sub'),
      realmRoles: [...new Set(client.tokenParsed?.realm_access?.roles ?? [])].sort(),
      clientRoles: Object.entries(client.tokenParsed?.resource_access ?? {})
        .map(([clientId, access]) => ({ client: clientId, roles: [...new Set(access.roles)].sort() }))
        .filter(access => access.roles.length > 0)
        .sort((a, b) => a.client.localeCompare(b.client)),
    });
  }

  private redirectUri(): string {
    return window.location.origin + window.location.pathname + window.location.search;
  }
}
