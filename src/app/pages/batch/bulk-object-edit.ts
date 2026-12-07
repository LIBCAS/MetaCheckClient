import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { MetacheckApiService, ObjectInfo, apiErrorMessage } from '../../services/metacheck-api.service';

const FIELDS = ['title', 'subTitle', 'partNumber', 'partName'] as const;

@Component({
  selector: 'app-bulk-object-edit',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, TranslatePipe],
  template: `
    <div class="bulk-editor">
      <div class="app-fxLayout app-row app-center-v app-toolbar">
        <div class="app-fxFlex">
          {{ 'batchDetail.bulk.objectsTitle' | translate }}
          <span class="app-pipe"></span>
          <strong>{{ 'batchDetail.bulk.objectsCount' | translate: { count: objects().length } }}</strong>
        </div>
        <button mat-icon-button type="button" class="refresh-bulk-objects" [disabled]="saving()"
          [attr.aria-label]="'common.refresh' | translate" (click)="reload()"><mat-icon>sync</mat-icon></button>
        <button mat-icon-button type="button" class="save-bulk-objects" [disabled]="!canSave()"
          [attr.aria-label]="'batchDetail.actions.saveBulkMetadata' | translate" (click)="save()"><mat-icon>save</mat-icon></button>
      </div>
      @if (saving()) { <mat-progress-bar mode="indeterminate" [attr.aria-label]="'batchDetail.a11y.savingBulkMetadata' | translate" /> }
      @if (error()) { <p class="bulk-error" role="alert">{{ error() }}</p> }
      <p class="bulk-help">{{ 'batchDetail.bulk.objectsHelp' | translate }}</p>
      <form class="bulk-form" [formGroup]="form" (ngSubmit)="save()">
        @for (field of fields; track field) {
          <mat-form-field appearance="outline">
            <mat-label>{{ ('proarc.mods.titleInfo/' + field) | translate }}</mat-label>
            <input matInput [formControlName]="field" [attr.data-field]="field" />
          </mat-form-field>
        }
      </form>
    </div>
  `,
  styleUrl: './bulk-page-edit.scss',
  styles: '.bulk-help { margin: 0; padding: 1rem; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BulkObjectEdit {
  readonly batchId = input.required<number>();
  readonly objects = input.required<readonly ObjectInfo[]>();
  readonly editable = input(true);
  readonly saved = output<void>();
  readonly dirtyChanged = output<boolean>();
  readonly savingChanged = output<boolean>();
  readonly refreshRequested = output<void>();
  protected readonly fields = FIELDS;
  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true }),
    subTitle: new FormControl('', { nonNullable: true }),
    partNumber: new FormControl('', { nonNullable: true }),
    partName: new FormControl('', { nonNullable: true }),
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly api = inject(MetacheckApiService);
  private readonly translator = inject(TranslateService);

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() =>
      this.dirtyChanged.emit(FIELDS.some(field => this.form.controls[field].value.length > 0)));
    effect(() => {
      if (this.editable() && !this.saving()) this.form.enable({ emitEvent: false });
      else this.form.disable({ emitEvent: false });
    });
  }

  canSave(): boolean {
    return this.editable() && !this.saving() && this.objects().length > 1
      && new Set(this.objects().map(object => object.model)).size === 1
      && FIELDS.some(field => this.form.controls[field].value.trim().length > 0);
  }

  save(): void {
    if (!this.canSave()) return;
    const elementsInfoResponse = FIELDS.flatMap(field => {
      const editedValue = this.form.controls[field].value.trim();
      return editedValue ? [{ field, edited: true, editedValue }] : [];
    });
    this.saving.set(true);
    this.savingChanged.emit(true);
    this.error.set(null);
    this.api.updateObjectMetadataBulk({ batchId: this.batchId(), updates: this.objects().map(object => ({
      pid: object.uuid, metadata: { elementsInfoResponse },
    })) }).pipe(finalize(() => { this.saving.set(false); this.savingChanged.emit(false); })).subscribe({
      next: () => { this.reset(); this.saved.emit(); },
      error: (error: unknown) => this.error.set(apiErrorMessage(error) ?? this.translator.instant('batchDetail.bulk.objectsError')),
    });
  }

  reload(): void {
    if (this.saving()) return;
    this.reset();
    this.refreshRequested.emit();
  }

  private reset(): void {
    this.form.reset(undefined, { emitEvent: false });
    this.error.set(null);
    this.dirtyChanged.emit(false);
  }
}
