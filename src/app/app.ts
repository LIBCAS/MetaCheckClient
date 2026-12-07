import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { NavBar } from './components/navbar/navbar';
import { Footer } from './components/footer/footer';
import { AppStateService } from './services/app-state.service';
import { MetacheckApiService } from './services/metacheck-api.service';
import { KeycloakAuthService } from './services/keycloak-auth.service';

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, NavBar, RouterOutlet, Footer, TranslatePipe],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly api = inject(MetacheckApiService);
  private readonly appState = inject(AppStateService);
  protected readonly auth = inject(KeycloakAuthService);

  constructor() {
    void this.auth.initialize();
    effect(onCleanup => {
      if (!this.auth.authenticated()) {
        this.appState.clearCurrentBatch();
        this.appState.setClientConfig({ standaloneApp: false });
        return;
      }
      const subscription = this.api.getClientConfig().subscribe({
        next: config => this.appState.setClientConfig(config),
        error: () => {},
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }
}
