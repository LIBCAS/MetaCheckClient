import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { NdkDefinition, NdkOption } from './ndk-definition';
import { NdkBinding, NdkDocument, NdkOperation } from './ndk-document';
import { confidenceRowClass } from './confidence';
import { SourceEvidence } from '../../services/metacheck-api.service';
import { ConfidenceIndicator } from '../../components/confidence-indicator';

@Component({
  selector: 'app-ndk-field',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatTooltipModule, TranslatePipe, ConfidenceIndicator],
  templateUrl: './ndk-field.html',
  styleUrl: './ndk-field.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.ndk-half]': 'definition().cols === 2', '[hidden]': 'visibleInstances().length === 0' },
})
export class NdkField {
  readonly definition = input.required<NdkDefinition>();
  readonly parentId = input('root');
  readonly document = input.required<NdkDocument>();
  readonly editable = input(false);
  readonly depth = input(0);
  readonly simplified = input(false);
  readonly operation = output<NdkOperation>();
  readonly evidence = input<readonly SourceEvidence[]>([]);
  readonly sourceSelected = output<SourceEvidence>();
  protected readonly instances = computed(() => this.document().instances(this.definition(), this.parentId()));
  protected readonly visibleInstances = computed(() => this.simplified()
    ? this.instances().filter(binding => this.document().visibleInSimpleForm(binding)) : this.instances());
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set());
  protected readonly opened = signal<ReadonlySet<string>>(new Set());
  private readonly translator = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly controls = new Map<string, { control: FormControl<string>; subscription: Subscription }>();

  constructor() {
    effect(() => {
      const ids = new Set(this.instances().map(binding => binding.id));
      for (const [id, entry] of this.controls) {
        if (!ids.has(id)) { entry.subscription.unsubscribe(); this.controls.delete(id); }
      }
      if (this.definition().kind === 'group') return;
      for (const binding of this.instances()) {
        const control = this.control(binding);
        const value = this.document().value(binding);
        if (control.value !== value) control.setValue(value, { emitEvent: false });
        if (!this.editable() || this.document().locked(binding)) control.disable({ emitEvent: false });
        else control.enable({ emitEvent: false });
      }
    });
    this.destroyRef.onDestroy(() => { for (const entry of this.controls.values()) entry.subscription.unsubscribe(); });
  }

  protected control(binding: NdkBinding): FormControl<string> {
    const existing = this.controls.get(binding.id);
    if (existing) return existing.control;
    const validators = [];
    if (binding.definition.required) validators.push(Validators.required);
    if (binding.definition.id === 'page/pageIndex') validators.push(Validators.pattern(/^[1-9]\d*$/));
    const control = new FormControl(this.document().value(binding), { nonNullable: true, validators });
    const subscription = control.valueChanges.subscribe(value => {
      if (this.editable()) this.operation.emit({ kind: 'value', id: binding.id, value });
    });
    this.controls.set(binding.id, { control, subscription });
    return control;
  }

  protected expanded(binding: NdkBinding): boolean {
    return !this.collapsed().has(binding.id) && (this.opened().has(binding.id) || this.document().exists(binding)
      || this.simplified() || this.definition().usage === 'M' || this.definition().fixed === true);
  }

  protected toggle(binding: NdkBinding): void {
    if (this.expanded(binding)) this.collapsed.update(ids => new Set([...ids, binding.id]));
    else {
      this.collapsed.update(ids => new Set([...ids].filter(id => id !== binding.id)));
      this.opened.update(ids => new Set([...ids, binding.id]));
    }
  }

  protected canAdd(): boolean {
    const definition = this.definition();
    if (!this.editable() || !definition.path.length || definition.kind === 'attribute' || definition.fixed) return false;
    const count = this.instances().filter(binding => this.document().exists(binding) && !this.document().isRemoved(binding)).length;
    return count < (definition.max ?? Infinity);
  }

  protected add(): void {
    if (this.canAdd()) this.operation.emit({ kind: 'add', parentId: this.parentId(), definition: this.definition() });
  }

  protected remove(binding: NdkBinding): void {
    if (this.editable() && !this.document().locked(binding)) this.operation.emit({ kind: 'remove', id: binding.id });
  }

  protected restore(binding: NdkBinding): void { this.operation.emit({ kind: 'restore', id: binding.id }); }
  protected reset(binding: NdkBinding): void { this.operation.emit({ kind: 'reset', id: binding.id }); }

  protected label(): string {
    return this.translator.instant(this.definition().labelKey);
  }

  protected options(binding: NdkBinding): readonly NdkOption[] {
    const value = this.document().value(binding);
    const options = this.definition().options ?? [];
    const empty = options.some(option => option.value === '') ? [] : [{ value: '', labelKey: 'common.empty' }];
    return [...empty, ...(value && !options.some(option => option.value === value) ? [{ value, labelKey: value }] : []), ...options];
  }

  protected status(binding: NdkBinding): string {
    if (!this.document().value(binding).trim()) return '';
    const action = this.document().changed(binding) ? 'pending' : this.document().provenance(binding).action;
    return `batchDetail.provenance.${action === 'unknown' ? 'generated' : action}`;
  }

  protected confidence(binding: NdkBinding): string {
    const score = this.document().changed(binding) ? null : this.document().provenance(binding).confidence;
    return score === null ? '' : `${Math.round(score * 10000) / 100} %`;
  }

  protected confidenceClass(binding: NdkBinding): string {
    if (!this.document().value(binding).trim()) return '';
    const changed = this.document().changed(binding);
    const provenance = this.document().provenance(binding);
    const action = changed ? 'annotate' : provenance.action;
    const className = confidenceRowClass(changed ? null : provenance.confidence, { [action]: 1 });
    return className === 'app-confidence-none' ? '' : className;
  }

  protected sources(binding: NdkBinding): readonly SourceEvidence[] {
    if (this.document().changed(binding) || !this.document().value(binding).trim()) return [];
    const provenance = this.document().provenance(binding);
    if (provenance.action !== 'extract' && provenance.action !== 'classify') return [];
    return this.evidence().filter(source => source.eventId === provenance.eventId);
  }

  protected fieldInfoLabel(binding: NdkBinding): string {
    const help = `${this.translator.instant('batchDetail.ndk.help')}: ${this.label()}`;
    const confidence = this.confidence(binding);
    return confidence ? `${help}, ${this.translator.instant('batchDetail.field.confidence')}: ${confidence}` : help;
  }

  protected fieldHint(binding: NdkBinding): string {
    const status = this.status(binding);
    const lines: string[] = [];
    const confidence = this.confidence(binding);
    if (confidence) lines.push(`${this.translator.instant('batchDetail.field.confidence')}: ${confidence}`);
    if (status) lines.push(this.translator.instant(status));
    const seen = new Set([this.document().value(binding)]);
    if (this.document().changed(binding)) {
      const original = this.document().originalValue(binding);
      lines.push(`${this.translator.instant('batchDetail.field.originalValue')}: ${this.displayValue(original)}`);
      seen.add(original);
    }
    for (const entry of this.document().provenanceValues(binding)) {
      if (seen.has(entry.value)) continue;
      seen.add(entry.value);
      if (!entry.value.trim()) continue;
      const action = ['annotate', 'extract', 'classify', 'import'].includes(entry.action) ? entry.action : 'generated';
      lines.push(`${this.translator.instant('batchDetail.provenance.' + action)}: ${this.displayValue(entry.value)}`);
    }
    if (this.help()) lines.push(this.help());
    return lines.join('\n\n');
  }

  private displayValue(value: string): string {
    const option = this.definition().options?.find(option => option.value === value);
    return option ? this.translator.instant(option.labelKey) : value || this.translator.instant('common.empty');
  }

  protected help(): string {
    return (this.definition().description ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}
