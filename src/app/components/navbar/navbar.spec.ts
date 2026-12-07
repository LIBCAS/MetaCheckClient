import { signal } from '@angular/core';
import { KeycloakAuthService } from '../../services/keycloak-auth.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { routes } from '../../app.routes';
import { AppStateService } from '../../services/app-state.service';
import { NavBar } from './navbar';
import { Profile } from '../../dialogs/profile/profile';

describe('NavBar', () => {
  let fixture: ComponentFixture<NavBar>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NavBar],
      providers: [provideRouter(routes),
        { provide: KeycloakAuthService, useValue: {
          initialize: () => Promise.resolve(), authenticated: signal(true), status: signal('authenticated'),
          username: signal('tester'), displayName: signal('Test User'), profile: signal(null), problem: signal(null),
          changePassword: vi.fn().mockResolvedValue(undefined), logout: vi.fn().mockResolvedValue(undefined),
        } }, provideTranslateService({ fallbackLang: 'en', lang: 'en' })],
    }).compileComponents();

    const translator = TestBed.inject(TranslateService);
    translator.setTranslation('en', {
      auth: { profile: 'Profile', accountDetails: 'Account details', changePassword: 'Change password', logout: 'Sign out',
        passwordError: 'Could not change password' },
      navbar: {
        about: 'About',
        batches: 'Batches',
        import: 'Imports',
        lang: {
          code: { en: 'EN' },
          desc: { cs: 'Czech', en: 'English' },
        },
      },
    });
    translator.use('en');
    fixture = TestBed.createComponent(NavBar);
  });

  it('should render import navigation only for standalone app', () => {
    const appState = TestBed.inject(AppStateService);
    appState.setClientConfig({
      standaloneApp: true,
    });

    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.app-logo img')?.getAttribute('alt')).toBe('Metacheck');
    expect(compiled.querySelector('mat-toolbar')).toBeTruthy();
    expect(compiled.querySelector('nav')?.textContent).toContain('Batches');
    expect(compiled.querySelector('nav')?.textContent).toContain('Imports');
    expect(compiled.querySelector('nav')?.textContent).toContain('About');
    expect(compiled.querySelector('nav')?.textContent).toContain('EN');
  });

  it('should hide import navigation for non-standalone app', () => {
    const appState = TestBed.inject(AppStateService);
    appState.setClientConfig({
      standaloneApp: false,
    });

    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('nav')?.textContent).toContain('Batches');
    expect(compiled.querySelector('nav')?.textContent).not.toContain('Imports');
    expect(compiled.querySelector('nav')?.textContent).toContain('About');
  });

  it('opens the profile menu with the identity and password and logout actions', async () => {
    fixture.detectChanges();
    const trigger = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.app-profile-button')!;
    expect(trigger.textContent).toContain('Profile');
    trigger.click();
    await fixture.whenStable();
    const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu.textContent).toContain('Test User');
    expect(menu.textContent).toContain('Account details');
    const password = Array.from(menu.querySelectorAll('button')).find(button => button.textContent?.includes('Change password'))!;
    password.click();
    await fixture.whenStable();
    expect(TestBed.inject(KeycloakAuthService).changePassword).toHaveBeenCalledOnce();
    trigger.click();
    await fixture.whenStable();
    const logout = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menu"] button'))
      .find(button => button.textContent?.includes('Sign out'))!;
    logout.click();
    await fixture.whenStable();
    expect(TestBed.inject(KeycloakAuthService).logout).toHaveBeenCalledOnce();
  });

  it('hides the profile menu for anonymous visitors', () => {
    const auth = TestBed.inject(KeycloakAuthService);
    (auth.authenticated as ReturnType<typeof signal<boolean>>).set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.app-profile-button')).toBeNull();
  });

  it('opens account details from the profile menu', async () => {
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.app-profile-button')!.click();
    await fixture.whenStable();
    const dialog = fixture.componentInstance.dialog;
    const open = vi.spyOn(dialog, 'open');
    Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menu"] button'))
      .find(button => button.textContent?.includes('Account details'))!.click();
    await fixture.whenStable();
    expect(open).toHaveBeenCalledWith(Profile, expect.objectContaining({ width: '520px' }));
    dialog.closeAll();
  });

  it('reports a password action failure without signing the user out', async () => {
    const auth = TestBed.inject(KeycloakAuthService);
    vi.mocked(auth.changePassword).mockRejectedValue(new Error('Unavailable'));
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.app-profile-button')!.click();
    await fixture.whenStable();
    Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menu"] button'))
      .find(button => button.textContent?.includes('Change password'))!.click();
    await fixture.whenStable();
    expect(document.querySelector('mat-snack-bar-container')?.textContent).toContain('Could not change password');
    expect(auth.authenticated()).toBe(true);
  });
});
