import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { TranslatePipe } from '@ngx-translate/core';
import { NdkField } from './ndk-field';
import { SourceEvidence } from '../../services/metacheck-api.service';
import { NDK_DEFINITIONS, NDK_MODEL_DEFINITIONS } from './ndk-definitions.generated';
import { resolveNdkModel } from './ndk-profile';
import { NdkDocument, NdkOperation } from './ndk-document';
import { XmlEditor } from './xml-editor';

export interface NdkEdit { mods: string; dirty: boolean; valid: boolean; }

@Component({
  selector: 'app-ndk-editor',
  imports: [NdkField, XmlEditor, MatButtonToggleModule, TranslatePipe],
  templateUrl: './ndk-editor.html',
  styleUrl: './ndk-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.xml-mode]': "viewMode() === 'xml'" },
})
export class NdkEditor {
  readonly mods = input<string | null>(null);
  readonly model = input.required<string>();
  readonly objectId = input<string | null>(null);
  readonly hierarchy = input<string | null>(null);
  readonly editable = input(false);
  readonly revision = input(0);
  readonly changed = output<NdkEdit>();
  readonly evidence = input<readonly SourceEvidence[]>([]);
  readonly sourceSelected = output<SourceEvidence>();
  protected readonly standard = signal<'rda' | 'aacr'>('rda');
  protected readonly viewMode = signal<'simple' | 'full' | 'xml'>('simple');
  protected readonly rawXml = signal<string | null>(null);
  protected readonly xmlInvalid = signal(false);
  private readonly xmlEdited = signal(false);
  private readonly originalXml = signal('');
  protected readonly xmlValue = computed(() => this.rawXml() ?? this.session().serialize());
  protected readonly session = signal(new NdkDocument(null));
  protected readonly error = signal<string | null>(null);
  protected readonly profile = computed(() => resolveNdkModel(this.model(), this.hierarchy()));
  protected readonly definitions = computed(() => {
    const profile = this.profile();
    return profile === 'page' ? NDK_DEFINITIONS.page : profile ? NDK_MODEL_DEFINITIONS[profile][this.standard()] : [];
  });
  protected readonly profileLabel = computed(() => `proarc.model.model:${this.profile()}`);
  private initialized = false;
  private initializedObject: string | null = null;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    effect(() => {
      const xml = this.mods();
      this.revision();
      this.model();
      this.hierarchy();
      const objectId = this.objectId();
      this.rawXml.set(null);
      this.xmlInvalid.set(false);
      this.xmlEdited.set(false);
      try {
        const session = new NdkDocument(xml);
        this.originalXml.set(session.serialize());
        if (!this.initialized || this.initializedObject !== objectId) {
          const value = session.document.getElementsByTagNameNS('http://www.loc.gov/mods/v3', 'descriptionStandard')[0]?.textContent?.trim().toLowerCase();
          const standard = value === 'aacr' || value === 'aacr2' ? 'aacr' : 'rda';
          this.standard.set(standard);
          this.initialized = true;
          this.initializedObject = objectId;
        }
        this.session.set(session);
        this.error.set(null);
      } catch (error: unknown) {
        this.originalXml.set(xml ?? '');
        this.rawXml.set(xml ?? '');
        this.xmlInvalid.set(true);
        this.error.set(error instanceof Error ? error.message : String(error));
      }
    });
    effect(() => {
      const session = this.session();
      const definitions = this.definitions();
      const mods = this.rawXml() ?? session.serialize();
      this.changed.emit({ mods, dirty: mods !== this.originalXml(), valid: this.profile() !== null && !this.error() && !this.xmlInvalid() && session.valid(definitions, 'root', this.xmlEdited() ? 'values' : 'changes') });
    });
  }

  protected editXml(xml: string): void {
    if (!this.editable()) return;
    this.rawXml.set(xml);
    this.xmlEdited.set(true);
    try {
      if (!xml.trim()) throw new Error('Empty XML');
      this.session.set(new NdkDocument(xml));
      this.xmlInvalid.set(false);
      this.error.set(null);
    } catch {
      this.xmlInvalid.set(true);
    }
  }

  protected apply(operation: NdkOperation): void {
    if (!this.editable() || this.xmlInvalid()) return;
    try {
      const before = operation.kind === 'add' ? new Set(this.session().instances(operation.definition, operation.parentId).map(binding => binding.id)) : null;
      this.session.update(session => session.apply(operation));
      this.rawXml.set(null);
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
