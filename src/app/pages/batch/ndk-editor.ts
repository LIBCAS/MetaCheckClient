import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { TranslatePipe } from '@ngx-translate/core';
import { NdkField } from './ndk-field';
import { SourceEvidence } from '../../services/metacheck-api.service';
import { NDK_DEFINITIONS } from './ndk-definitions.generated';
import { NdkDocument, NdkOperation } from './ndk-document';

export interface NdkEdit { mods: string; dirty: boolean; valid: boolean; }

@Component({
  selector: 'app-ndk-editor',
  imports: [NdkField, ReactiveFormsModule, MatFormFieldModule, MatSelectModule, MatButtonToggleModule, TranslatePipe],
  templateUrl: './ndk-editor.html',
  styleUrl: './ndk-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NdkEditor {
  readonly mods = input<string | null>(null);
  readonly model = input.required<string>();
  readonly editable = input(false);
  readonly revision = input(0);
  readonly changed = output<NdkEdit>();
  readonly evidence = input<readonly SourceEvidence[]>([]);
  readonly sourceSelected = output<SourceEvidence>();
  protected readonly standard = signal<'rda' | 'aacr'>('rda');
  protected readonly simpleForm = signal(true);
  protected readonly standardControl = new FormControl<'rda' | 'aacr'>('rda', { nonNullable: true });
  protected readonly session = signal(new NdkDocument(null));
  protected readonly error = signal<string | null>(null);
  protected readonly definitions = computed(() => NDK_DEFINITIONS[this.model() === 'page' ? 'page' : this.standard()]);
  private initialized = false;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    effect(() => {
      const xml = this.mods();
      this.revision();
      this.model();
      try {
        const session = new NdkDocument(xml);
        if (!this.initialized) {
          const value = session.document.getElementsByTagNameNS('http://www.loc.gov/mods/v3', 'descriptionStandard')[0]?.textContent?.trim().toLowerCase();
          if (value === 'aacr') {
            this.standard.set('aacr');
            this.standardControl.setValue('aacr', { emitEvent: false });
          }
          this.initialized = true;
        }
        this.session.set(session);
        this.error.set(null);
      } catch (error: unknown) {
        this.error.set(error instanceof Error ? error.message : String(error));
      }
    });
    effect(() => {
      const session = this.session();
      const definitions = this.definitions();
      this.changed.emit({ mods: session.serialize(), dirty: session.dirty, valid: !this.error() && session.valid(definitions, 'root', 'changes') });
    });
    this.standardControl.valueChanges.pipe(takeUntilDestroyed()).subscribe(standard => this.standard.set(standard));
  }

  protected apply(operation: NdkOperation): void {
    if (!this.editable()) return;
    try {
      const before = operation.kind === 'add' ? new Set(this.session().instances(operation.definition, operation.parentId).map(binding => binding.id)) : null;
      this.session.update(session => session.apply(operation));
      const focus = operation.kind === 'add'
        ? this.session().instances(operation.definition, operation.parentId).find(binding => !before?.has(binding.id))?.id
        : operation.kind === 'remove' || operation.kind === 'restore' ? operation.id : undefined;
      if (focus) setTimeout(() => {
        if (this.destroyRef.destroyed) return;
        const row = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-binding]'))
          .find(element => element.dataset['binding'] === focus);
        (row?.querySelector<HTMLElement>('input, textarea, mat-select') ?? row?.querySelector<HTMLElement>('button'))?.focus();
      });
    }
    catch (error: unknown) { this.error.set(error instanceof Error ? error.message : String(error)); }
  }
}
