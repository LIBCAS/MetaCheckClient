import { ChangeDetectionStrategy, Component, TemplateRef, effect, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';
import { MetacheckApiService, ObjectInfo } from '../../services/metacheck-api.service';

@Component({
  selector: 'app-object-pages',
  imports: [MatButtonModule, MatProgressBarModule, NgTemplateOutlet, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section [attr.aria-label]="'batchDetail.objectPages.action' | translate" [attr.aria-busy]="loading()">
      <h3>{{ label() }}</h3>
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" [attr.aria-label]="'batchDetail.a11y.loadingObjects' | translate" />
      } @else if (failed()) {
        <p role="alert">{{ 'batchDetail.objectPages.error' | translate }}</p>
        <button mat-button type="button" (click)="revision.update(increment)">{{ 'common.refresh' | translate }}</button>
      } @else {
        <p role="status">{{ 'batchDetail.objectPages.count' | translate: { count: pages().length } }}</p>
        <ng-container [ngTemplateOutlet]="thumbnails()" [ngTemplateOutletContext]="{ $implicit: pages() }" />
        @if (pages().length === 0) {
          <p>{{ 'batchDetail.objectPages.empty' | translate }}</p>
        }
      }
    </section>
  `,
  styles: `
    :host { display: block; height: 100%; overflow-y: auto; }
    section { padding: 8px; }
    h3 { margin: 0 0 8px; overflow-wrap: anywhere; }
  `,
})
export class ObjectPages {
  readonly batchId = input.required<number>();
  readonly object = input.required<ObjectInfo>();
  readonly label = input.required<string>();
  readonly thumbnails = input.required<TemplateRef<{ $implicit: readonly ObjectInfo[] }>>();
  protected readonly api = inject(MetacheckApiService);
  protected readonly pages = signal<readonly ObjectInfo[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly revision = signal(0);
  protected readonly increment = (value: number) => value + 1;

  constructor() {
    effect(onCleanup => {
      const batchId = this.batchId();
      const object = this.object();
      this.revision();
      this.pages.set([]);
      this.failed.set(false);
      this.loading.set(true);
      const subscription = this.api.getObjectPages(batchId, object.uuid).subscribe({
        next: pages => {
          this.pages.set(pages);
          this.loading.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.loading.set(false);
        },
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }

}
