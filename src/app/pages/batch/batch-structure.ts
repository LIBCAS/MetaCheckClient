import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MatIconModule } from '@angular/material/icon';
import { BatchStructure, MetacheckApiService, ObjectInfo, StructureElement, apiErrorMessage } from '../../services/metacheck-api.service';
import { objectModelKey } from '../../i18n/metacheck-translation-keys';
import { ndkObjectContext, resolveNdkModel } from './ndk-profile';
import { proarcObjectLabel, proarcPageLabel } from './proarc-object-label';
import { confidenceRowClass } from './confidence';
import { ConfidenceIndicator } from '../../components/confidence-indicator';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatButtonModule } from '@angular/material/button';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, finalize, from, map, mergeMap } from 'rxjs';
import { StructureDialog, StructureDialogResult } from './structure-dialog';
import { canMoveStructure, canDeleteStructure, deleteStructure, StructureDropPosition, structureDraftSignature, withDraftRules, dropStructureGroup, reorderStructureGroup } from './structure-edit';

export interface StructureRow {
  element: StructureElement;
  depth: number;
  ancestors: readonly string[];
  hasChildren: boolean;
}

export function structureRows(elements: readonly StructureElement[]): StructureRow[] {
  const byId = new Map(elements.map(element => [element.id, element]));
  const children = new Map<string, StructureElement[]>();
  for (const element of elements) {
    if (element.parent_id && byId.has(element.parent_id)) {
      const siblings = children.get(element.parent_id) ?? [];
      siblings.push(element);
      children.set(element.parent_id, siblings);
    }
  }
  const result: StructureRow[] = [];
  const visited = new Set<string>();
  const visit = (first: StructureElement): void => {
    const stack = [{ element: first, ancestors: [] as string[] }];
    while (stack.length) {
      const current = stack.pop()!;
      if (visited.has(current.element.id)) continue;
      visited.add(current.element.id);
      const descendants = children.get(current.element.id) ?? [];
      result.push({ ...current, depth: current.ancestors.length, hasChildren: descendants.length > 0 });
      for (const child of [...descendants].reverse()) {
        stack.push({ element: child, ancestors: [...current.ancestors, current.element.id] });
      }
    }
  };
  elements.filter(element => !element.parent_id || !byId.has(element.parent_id)).forEach(visit);
  // Keep malformed/orphaned source data visible without recursing forever.
  elements.forEach(visit);
  return result;
}

@Component({
  selector: 'app-batch-structure',
  imports: [TranslatePipe, MatIconModule, MatMenuModule, MatButtonModule, MatDialogModule, ConfidenceIndicator],
  templateUrl: './batch-structure.html',
  styleUrl: './batch-structure.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BatchStructureView {
  readonly batchId = input.required<number>();
  readonly objects = input<readonly ObjectInfo[]>([]);
  readonly selectedIds = input<ReadonlySet<string>>(new Set());
  readonly revision = input(0);
  readonly editable = input(false);
  readonly busy = input(false);
  readonly saved = output<void>();
  readonly refreshed = output<void>();
  readonly dirtyChanged = output<boolean>();
  readonly savingChanged = output<boolean>();
  readonly dirty = signal(false);
  private baseline: readonly StructureElement[] = [];
  private pendingFocusId?: string;
  private notifyRefresh = false;
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private structureRevision: string | undefined;
  protected readonly saving = signal(false);
  protected readonly dragging = signal<readonly string[]>([]);
  private readonly localSelection = signal<ReadonlySet<string> | null>(null);
  private selectionAnchor: string | null = null;
  private readonly selectedPageIds = computed(() => {
    const local = this.localSelection();
    if (local !== null) return new Set(this.elements().filter(node => node.type === 'page' && local.has(node.id)).map(node => node.id));
    const selected = new Set([...this.selectedIds()].map(id => id.replace(/^uuid:/, '')));
    return new Set(this.elements().filter(node => node.type === 'page' && selected.has(node.id.replace(/^uuid:/, ''))).map(node => node.id));
  });
  protected readonly selectedPagesForMove = computed(() => this.allRows()
    .filter(row => row.element.type === 'page' && this.selectedPageIds().has(row.element.id)).map(row => row.element.id));
  protected readonly dropTarget = signal<string | null>(null);
  protected readonly dropPosition = signal<StructureDropPosition | null>(null);
  protected readonly canEdit = computed(() => this.editable() && !this.busy() && !this.loading()
    && !this.saving() && this.elements().every(node => Array.isArray(node.allowedChildren)));
  readonly canSave = computed(() => this.dirty() && this.canEdit());
  readonly canRefresh = computed(() => !this.saving() && !this.loading() && !this.busy());
  readonly objectSelected = output<ObjectInfo>();
  readonly objectsSelected = output<readonly ObjectInfo[]>();
  private readonly api = inject(MetacheckApiService);
  protected readonly elements = signal<readonly StructureElement[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly errorDetail = signal<string | null>(null);
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set());
  private readonly retryRevision = signal(0);
  protected modelKey(node: StructureElement): string {
    const context = ndkObjectContext(node.id, node.type, this.elements());
    return objectModelKey(context.model, context.hierarchy);
  }
  private readonly allRows = computed(() => structureRows(this.elements()));
  protected readonly rows = computed(() => this.allRows().filter(
    row => !row.ancestors.some(id => this.collapsed().has(id))));
  private readonly objectById = computed(() => new Map(this.objects().map(object => [object.uuid.replace(/^uuid:/, ''), object])));
  protected isRepresentativePage(id: string): boolean {
    return this.objectById().get(id.replace(/^uuid:/, ''))?.elementsInfoResponse
      ?.some(field => field.field === 'genre' && field.value === 'reprePage') ?? false;
  }
  private readonly labelRevision = signal(0);
  private readonly labelMetadata = signal<ReadonlyMap<string, string | null>>(new Map());
  private readonly translator = inject(TranslateService);
  private readonly languageChanged = toSignal(this.translator.onLangChange);
  private readonly labels = computed(() => {
    this.languageChanged();
    const metadata = this.labelMetadata();
    return new Map(this.elements().map(node => {
      const id = node.id.replace(/^uuid:/, '');
      const object = this.objectById().get(id);
      const field = (name: string) => object?.elementsInfoResponse?.find(field => field.field === name)?.value;
      const context = ndkObjectContext(node.id, node.type, this.elements());
      const model = resolveNdkModel(context.model, context.hierarchy);
      const label = model === 'page'
        ? proarcPageLabel(field('pageNumber'), field('pageType'), type => this.translator.instant(`proarc.pageType.${type}`))
        : metadata.has(id) ? proarcObjectLabel(metadata.get(id) ?? null, model) : field('title')?.trim() ?? '';
      return [id, label || node.title?.trim() || ''];
    }));
  });

  constructor() {
    effect(onCleanup => {
      const batchId = this.batchId();
      const objects = this.objects();
      this.labelRevision();
      const nodes = untracked(this.elements);
      const available = new Map(objects.map(object => [object.uuid.replace(/^uuid:/, ''), object]));
      this.labelMetadata.set(new Map());
      const subscription = from(nodes.filter(node => node.type !== 'page' && available.has(node.id.replace(/^uuid:/, '')))).pipe(
        mergeMap(node => {
          const id = node.id.replace(/^uuid:/, '');
          return this.api.getObjectMetadata(batchId, available.get(id)!.uuid).pipe(
            map(metadata => ({ id, mods: metadata.mods })), catchError(() => EMPTY),
          );
        }, 4),
      ).subscribe(({ id, mods }) => this.labelMetadata.update(values => new Map([...values, [id, mods]])));
      onCleanup(() => subscription.unsubscribe());
    });
    effect(onCleanup => {
      const batchId = this.batchId();
      this.revision();
      this.retryRevision();
      this.loading.set(true);
      this.failed.set(false);
      this.errorDetail.set(null);
      // Retain a draft if refreshing fails; discard it only after a successful response.
      const subscription = this.api.getBatchStructure(batchId).subscribe({
        next: structure => {
          this.acceptServer(structure);
          this.loading.set(false);
          if (this.notifyRefresh) { this.notifyRefresh = false; this.refreshed.emit(); }
        },
        error: (error: unknown) => {
          this.failed.set(this.elements().length === 0);
          this.errorDetail.set(apiErrorMessage(error));
          this.loading.set(false);
        },
      });
      onCleanup(() => subscription.unsubscribe());
    });
  }

  protected nodeTitle(id: string): string {
    return this.labels().get(id.replace(/^uuid:/, '')) ?? '';
  }
  protected uuidLabel(id: string): string { return `uuid:${id.replace(/^uuid:/, '')}`; }
  protected creatable(node: StructureElement): readonly string[] { return (node.allowedChildren ?? []).filter(type => type !== 'page'); }
  private readonly parentChoices = computed(() => {
    const nodes = this.elements();
    const index = new Map(nodes.map(node => [node.id, node]));
    return new Map(nodes.map(node => [node.id, nodes.filter(parent => canMoveStructure(nodes, node.id, parent.id, index))]));
  });
  private moveIds(node: StructureElement): readonly string[] {
    const selection = this.selectedPagesForMove();
    return node.type === 'page' && selection.includes(node.id) ? selection : [node.id];
  }
  protected destinations(node: StructureElement): readonly StructureElement[] {
    const ids = this.moveIds(node);
    if (ids.length < 2) return this.parentChoices().get(node.id) ?? [];
    return this.elements().filter(parent => ids.some(id => this.elements().find(page => page.id === id)?.parent_id !== parent.id)
      && dropStructureGroup(this.elements(), ids, parent.id, 'inside') !== this.elements());
  }
  protected deletable(node: StructureElement): boolean { return canDeleteStructure(this.elements(), node.id); }
  protected canReorder(node: StructureElement, direction: -1 | 1): boolean {
    return reorderStructureGroup(this.elements(), this.moveIds(node), direction) !== this.elements();
  }
  protected reorder(node: StructureElement, direction: -1 | 1): void {
    if (this.canEdit()) this.stage(reorderStructureGroup(this.elements(), this.moveIds(node), direction));
  }
  protected openAction(mode: 'add' | 'move' | 'delete', node: StructureElement): void {
    if (!this.canEdit()) return;
    if ((mode === 'add' && !this.creatable(node).length) || (mode === 'move' && !this.destinations(node).length)
      || (mode === 'delete' && !this.deletable(node))) return;
    const movingIds = this.moveIds(node);
    this.dialog.open<StructureDialog, import('./structure-dialog').StructureDialogData, StructureDialogResult>(StructureDialog, {
      width: '520px', maxWidth: '95vw',
      data: { mode, node, elements: this.elements(), selectionCount: mode === 'move' ? movingIds.length : 1, types: this.creatable(node), parents: this.destinations(node).map(parent => ({ node: parent, title: this.nodeTitle(parent.id) })) },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      if (!result || !this.canEdit()) return;
      if (mode === 'add') {
        const id = crypto.randomUUID();
        this.stage([...this.elements(), { id, type: result.type, parent_id: node.id, title: result.title }], id);
      } else if (mode === 'move') this.stage(dropStructureGroup(this.elements(), movingIds, result.parentId, 'inside'));
      else this.stage(deleteStructure(this.elements(), node.id));
    });
  }
  protected dragStart(event: DragEvent, node: StructureElement): void {
    if (!this.canEdit() || !node.parent_id) { event.preventDefault(); return; }
    if (node.type === 'page' && !this.selectedPageIds().has(node.id)) {
      this.localSelection.set(new Set([node.id]));
      this.selectionAnchor = node.id;
    } else if (node.type !== 'page') {
      this.localSelection.set(new Set());
      this.selectionAnchor = null;
    }
    const ids = this.moveIds(node);
    this.dragging.set(ids);
    event.dataTransfer?.setData('text/plain', JSON.stringify(ids));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }
  private dropPlan(event: DragEvent, node: StructureElement): StructureDropPosition | null {
    const ids = this.dragging();
    if (!this.canEdit() || !ids.length) return null;
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const fraction = bounds.height > 0 ? (event.clientY - bounds.top) / bounds.height : .5;
    const inside = fraction >= .25 && fraction <= .75 && dropStructureGroup(this.elements(), ids, node.id, 'inside') !== this.elements();
    const position: StructureDropPosition = inside ? 'inside' : fraction < .5 ? 'before' : 'after';
    return dropStructureGroup(this.elements(), ids, node.id, position) === this.elements() ? null : position;
  }
  protected dragOver(event: DragEvent, node: StructureElement): void {
    const position = this.dropPlan(event, node);
    if (!position) { this.dropTarget.set(null); this.dropPosition.set(null); return; }
    event.preventDefault();
    event.stopPropagation();
    this.dropTarget.set(node.id);
    this.dropPosition.set(position);
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }
  protected drop(event: DragEvent, node: StructureElement): void {
    const ids = this.dragging();
    const position = this.dropPlan(event, node);
    event.preventDefault();
    event.stopPropagation();
    this.endDrag();
    if (ids.length && position && this.canEdit()) this.stage(dropStructureGroup(this.elements(), ids, node.id, position));
  }
  protected endDrag(): void { this.dragging.set([]); this.dropTarget.set(null); this.dropPosition.set(null); }
  private stage(nodes: readonly StructureElement[], focusId?: string): void {
    if (!this.canEdit() || nodes === this.elements()) return;
    this.elements.set(withDraftRules(nodes));
    if (focusId) this.pendingFocusId = focusId;
    this.errorDetail.set(null);
    const dirty = structureDraftSignature(this.elements()) !== structureDraftSignature(this.baseline);
    this.dirty.set(dirty);
    this.dirtyChanged.emit(dirty);
  }
  private acceptServer(structure: BatchStructure): void {
    this.structureRevision = structure.revision;
    this.baseline = structure.elements;
    const selection = untracked(this.localSelection);
    if (selection !== null) {
      const pages = new Set(structure.elements.map(node => node.id));
      this.localSelection.set(new Set([...selection].filter(id => pages.has(id))));
    }
    this.pendingFocusId = undefined;
    this.elements.set(structure.elements);
    this.labelRevision.update(value => value + 1);
    this.dirty.set(false);
    this.dirtyChanged.emit(false);
  }
  private changeSaving(value: boolean): void { this.saving.set(value); this.savingChanged.emit(value); }
  refresh(): void {
    if (this.saving()) return;
    this.notifyRefresh = true;
    this.retryRevision.update(value => value + 1);
  }
  save(): void {
    if (!this.canEdit() || !this.dirty()) return;
    const nodes = this.elements();
    const focusId = this.pendingFocusId;
    this.changeSaving(true);
    this.errorDetail.set(null);
    this.api.updateBatchStructure(this.batchId(), {
      revision: this.structureRevision,
      elements: nodes.map(node => ({ id: node.id, type: node.type, parent_id: node.parent_id,
        ...(node.title !== undefined ? { title: node.title } : {}) })),
    }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.changeSaving(false))).subscribe({
      next: structure => {
        this.acceptServer(structure);
        this.pendingFocusId = undefined;
        this.changeSaving(false);
        const created = focusId ? structure.elements.find(node => node.id === focusId) : undefined;
        if (created) this.objectSelected.emit({ uuid: created.id, model: created.type });
        this.saved.emit();
      },
      error: (error: unknown) => this.errorDetail.set(apiErrorMessage(error) ?? String(error)),
    });
  }

  protected retry(): void { this.refresh(); }
  protected toggle(id: string): void {
    this.collapsed.update(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  protected confidenceClass(id: string): string {
    const object = this.objectById().get(id.replace(/^uuid:/, ''));
    return confidenceRowClass(object?.percentage, object?.provenanceCounts);
  }
  protected selected(id: string): boolean {
    const local = this.localSelection();
    if (local !== null) return local.has(id);
    const object = this.objectById().get(id.replace(/^uuid:/, ''));
    return object !== undefined && this.selectedIds().has(object.uuid);
  }
  protected select(element: StructureElement, event?: MouseEvent): void {
    if (this.busy() || this.saving() || this.loading()) return;
    const toggle = !!(event?.ctrlKey || event?.metaKey);
    const range = !!event?.shiftKey;
    {
      const current = this.localSelection() ?? new Set(this.elements().filter(node => {
        const object = this.objectById().get(node.id.replace(/^uuid:/, ''));
        return object && this.selectedIds().has(object.uuid);
      }).map(node => node.id));
      const peers = new Set(this.elements().filter(node => node.type === element.type).map(node => node.id));
      let next = new Set<string>();
      if (range) {
        const pages = this.rows().filter(row => row.element.type === element.type).map(row => row.element.id);
        const anchor = this.selectionAnchor ?? pages.find(id => current.has(id)) ?? element.id;
        const from = pages.indexOf(anchor);
        const to = pages.indexOf(element.id);
        next = toggle ? new Set([...current].filter(id => peers.has(id))) : new Set();
        if (from >= 0 && to >= 0) {
          pages.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(id => next.add(id));
        } else next.add(element.id);
        event?.preventDefault();
        window.getSelection()?.removeAllRanges();
        if (this.selectionAnchor === null) this.selectionAnchor = anchor;
      } else if (toggle) {
        next = new Set([...current].filter(id => peers.has(id)));
        if (next.has(element.id)) next.delete(element.id); else next.add(element.id);
        this.selectionAnchor = element.id;
      } else {
        next.add(element.id);
        this.selectionAnchor = element.id;
      }
      this.localSelection.set(next);
      if (toggle || range) {
        if (!this.dirty()) this.objectsSelected.emit(this.allRows().filter(row => next.has(row.element.id)).map(row =>
          this.objectById().get(row.element.id.replace(/^uuid:/, '')) ?? { uuid: row.element.id, model: row.element.type }));
        return;
      }
    }
    if (this.dirty()) return;
    this.objectSelected.emit(this.objectById().get(element.id.replace(/^uuid:/, ''))
      ?? { uuid: element.id, model: element.type });
  }
}
