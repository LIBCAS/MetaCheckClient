import { HttpErrorResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  DestroyRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  viewChild,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { FinishBatchDialog } from './finish-batch-dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import {MatButtonToggleModule} from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SplitAreaComponent, SplitComponent } from 'angular-split';
import { EMPTY, catchError, finalize, forkJoin, from, map, mergeMap } from 'rxjs';

import { AppStateService } from '../../services/app-state.service';
import {
  Batch as BatchInfo,
  MetadataResponse,
  SourceEvidence,
  StructureElement,
  MetacheckApiService,
  ObjectElementInfo,
  ObjectInfo,
  apiErrorMessage,
} from '../../services/metacheck-api.service';
import { FormsModule } from '@angular/forms';
import { MatChipsModule } from '@angular/material/chips';
import { MatTooltip, MatTooltipModule } from "@angular/material/tooltip";
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ConfidenceHelp } from '../../dialogs/confidence-help/confidence-help';
import { ConfidenceIndicator } from '../../components/confidence-indicator';
import {
  batchStateKey,
  metadataValueKey,
  objectModelKey,
} from '../../i18n/metacheck-translation-keys';
import { confidenceRowClass } from './confidence';
import { ModsMetadataRow, readModsMetadata, writeModsMetadata } from './mods-metadata';
import { SourceImage } from './source-image';
import { ObjectPages } from './object-pages';
import { ProtectedImage } from '../../components/protected-image.directive';
import { BatchStructureView } from './batch-structure';
import { BulkPageEdit } from './bulk-page-edit';
import { BulkObjectEdit } from './bulk-object-edit';
import { NdkEdit, NdkEditor } from './ndk-editor';
import { NDK_DEFINITIONS } from './ndk-definitions.generated';
import { ndkObjectContext, resolveNdkModel } from './ndk-profile';
import { proarcObjectLabel, proarcPageLabel } from './proarc-object-label';

type ObjectViewType = 'list' | 'images' | 'structure' | 'pages';

@Component({
  selector: 'app-batch',
  imports: [
    FormsModule,
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    MatButtonToggleModule,
    MatCardModule,
    MatProgressBarModule,
    MatTableModule,
    RouterLink,
    SplitAreaComponent,
    SplitComponent,
    MatChipsModule,
    MatTooltipModule,
    ConfidenceHelp,
    ConfidenceIndicator,
    BulkPageEdit,
    BulkObjectEdit,
    BatchStructureView,
    SourceImage,
    ObjectPages,
    NgTemplateOutlet,
    ProtectedImage,
    NdkEditor,
    TranslatePipe
],
  templateUrl: './batch.html',
  styleUrl: './batch.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class Batch implements OnInit, OnDestroy {
  public readonly api = inject(MetacheckApiService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly appState = inject(AppStateService);
  private readonly route = inject(ActivatedRoute);
  private readonly translator = inject(TranslateService);
  private readonly percentFormatter = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });

  protected readonly structureEditor = viewChild(BatchStructureView);
  protected readonly imageViewer = viewChild(SourceImage);
  @ViewChild(BulkPageEdit) private bulkEditor?: BulkPageEdit;
  @ViewChild(BulkObjectEdit) private bulkObjectEditor?: BulkObjectEdit;

  protected readonly structureDirty = signal(false);
  protected readonly structureSaving = signal(false);
  protected readonly bulkDirty = signal(false);
  protected readonly bulkSaving = signal(false);
  protected readonly metadataRevision = signal(0);
  protected readonly formDirty = computed(() => this.metadataDirty() || this.bulkDirty());
  protected readonly anySaving = computed(() => this.finishing() || this.savingMetadata() || this.structureSaving() || this.bulkSaving());
  protected readonly structurePending = computed(() => this.structureDirty() || this.structureSaving());
  protected readonly objectsPanelLocked = computed(() => this.formDirty() || this.savingMetadata() || this.bulkSaving() || this.loadingObjects() || this.finishing());
  protected readonly formPanelLocked = computed(() => this.structurePending() || this.loadingObjects() || this.finishing());
  protected readonly pendingChanges = computed(() => this.formDirty() || this.structureDirty());

  @ViewChild('objectsScroll') private objectsScroll?: ElementRef<HTMLElement>;

  protected readonly displayedObjectColumns = [
    'model',
    'percentage',
    'origin',
    'pageType',
    'pageNumber',
    'pageSide',
    'pageIndex',
    'genre',
    'uuid',
  ];

  private readonly ndkPageFields = NDK_DEFINITIONS.page[0].children ?? [];
  protected readonly pageTypeOptions = this.ndkPageFields.find(field => field.id === 'page/pageType')?.options?.map(option => option.value) ?? [];
  protected readonly sideOptions = this.ndkPageFields.find(field => field.id === 'page/position')?.options?.map(option => option.value) ?? [];
  protected readonly genreOptions = ['page', 'reprePage'] as const;
  protected readonly batchId = signal<number | null>(null);
  protected readonly objects = signal<readonly ObjectInfo[]>([]);
  protected readonly selectedObject = signal<ObjectInfo | null>(null);
  protected readonly objectPagesParent = signal<{ object: ObjectInfo; label: string } | null>(null);
  protected readonly objectPagesObject = computed(() => {
    const parent = this.objectPagesParent();
    return parent ? this.objects().find(object => object.uuid.replace(/^uuid:/, '') === parent.object.uuid.replace(/^uuid:/, '')) ?? parent.object : null;
  });
  protected readonly selectedObjectIds = signal<ReadonlySet<string>>(new Set());
  private readonly treeSelection = signal<readonly ObjectInfo[] | null>(null);
  protected readonly selectedObjects = computed(() => this.treeSelection()
    ?? this.objects().filter(object => this.selectedObjectIds().has(object.uuid)));
  protected readonly selectedPages = computed(() =>
    this.selectedObjects().filter(object => this.isPageObject(object)),
  );
  protected readonly canViewObjectPages = computed(() => {
    const object = this.selectedObject();
    if (!object || this.selectedObjectIds().size !== 1) return false;
    const context = ndkObjectContext(object.uuid, object.model, this.structureElements());
    const model = resolveNdkModel(context.model, context.hierarchy);
    return model === 'ndkchapter' || model === 'ndkarticle';
  });
  protected readonly isBulkPageSelection = computed(() => this.selectedObjects().length > 1
    && this.selectedPages().length === this.selectedObjects().length);
  protected readonly isBulkObjectSelection = computed(() => {
    const objects = this.selectedObjects();
    if (objects.length < 2 || new Set(objects.map(object => object.model)).size !== 1) return false;
    const models = objects.map(object => {
      const context = ndkObjectContext(object.uuid, object.model, this.structureElements());
      return resolveNdkModel(context.model, context.hierarchy);
    });
    return models[0] !== null && models[0] !== 'page' && models.every(model => model === models[0]);
  });
  protected readonly imageObject = signal<ObjectInfo | null>(null);
  protected readonly imageUrl = signal<string | null>(null);
  protected readonly imagePinned = signal(false);
  protected readonly sourceEvidence = signal<SourceEvidence | null>(null);
  protected readonly metadata = signal<MetadataResponse | null>(null);
  private readonly structureElements = signal<readonly StructureElement[]>([]);
  private readonly thumbnailMetadata = signal<ReadonlyMap<string, string | null>>(new Map());
  private readonly thumbnailLabels = computed(() => {
    const metadata = this.thumbnailMetadata();
    const nodes = this.structureElements();
    const structureById = new Map(nodes.map(node => [node.id.replace(/^uuid:/, ''), node]));
    return new Map(this.objects().filter(object => !this.isPageObject(object)).map(object => {
      const id = object.uuid.replace(/^uuid:/, '');
      const context = ndkObjectContext(object.uuid, object.model, nodes);
      const label = metadata.has(id)
        ? proarcObjectLabel(metadata.get(id) ?? null, resolveNdkModel(context.model, context.hierarchy))
        : String(this.objectElementValue(object, 'title') ?? '').trim();
      return [id, label || structureById.get(id)?.title?.trim() || `uuid:${id}`];
    }));
  });
  protected readonly metadataContext = computed(() => {
    const metadata = this.metadata();
    return metadata ? ndkObjectContext(metadata.uuid, metadata.model, this.structureElements()) : null;
  });
  protected readonly selectedObjectLabel = computed(() => {
    this.translator.currentLang();
    const object = this.selectedObject();
    if (!object) return '-';
    const id = object.uuid.replace(/^uuid:/, '');
    const nodes = this.structureElements();
    const context = ndkObjectContext(object.uuid, object.model, nodes);
    const model = resolveNdkModel(context.model, context.hierarchy);
    const metadata = this.metadata();
    const xml = metadata?.uuid.replace(/^uuid:/, '') === id
      ? metadata.mods : this.thumbnailMetadata().get(id) ?? null;
    const label = model === 'page'
      ? proarcPageLabel(
          String(this.objectElementValue(object, 'pageNumber') ?? ''),
          String(this.objectElementValue(object, 'pageType') ?? ''),
          type => this.translator.instant(`proarc.pageType.${type}`),
        )
      : xml !== null ? proarcObjectLabel(xml, model) : String(this.objectElementValue(object, 'title') ?? '').trim();
    return label || nodes.find(node => node.id.replace(/^uuid:/, '') === id)?.title?.trim() || '-';
  });
  protected readonly metadataRows = signal<readonly ModsMetadataRow[]>([]);
  protected readonly metadataDraft = signal<string | null>(null);
  protected readonly metadataFormValid = signal(true);
  protected readonly structureRevision = signal(0);
  protected readonly loadingObjects = signal(false);
  protected readonly loadingImage = signal(false);
  protected readonly loadingMetadata = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly imageError = signal<string | null>(null);
  protected readonly metadataError = signal<string | null>(null);
  protected readonly metadataDirty = signal(false);
  protected readonly savingMetadata = signal(false);
  protected readonly retrying = signal(false);
  protected readonly finishing = signal(false);
  protected readonly downloading = signal(false);
  protected readonly downloadError = signal<string | null>(null);
  protected readonly canDownload = computed(() => {
    const state = this.currentBatch()?.state;
    return (state === 'GENERATED' || state === 'EDITING' || state === 'EDITED')
      && !this.downloading() && !this.pendingChanges() && !this.anySaving()
      && !this.loadingObjects() && !this.loadingMetadata();
  });
  private readonly confirmingFinish = signal(false);
  protected readonly finishSucceeded = signal(false);
  protected readonly canFinish = computed(() => this.metadataEditable() && !this.confirmingFinish() && !this.pendingChanges()
    && !this.anySaving() && !this.loadingObjects() && !this.loadingMetadata());
  protected readonly batchStateKey = batchStateKey;

  protected readonly metadataValueKey = metadataValueKey;
  protected objectModelKey(model: string | null | undefined, uuid?: string): string {
    const context = uuid && model ? ndkObjectContext(uuid, model, this.structureElements()) : null;
    return objectModelKey(model, context?.hierarchy);
  }
  protected readonly currentBatch = computed(() => {
    const currentBatch = this.appState.currentBatch();
    const batchId = this.batchId();

    if (currentBatch?.batchId !== batchId) {
      return null;
    }

    return currentBatch;
  });
  protected readonly currentBatchPathName = computed(() => this.pathName(this.currentBatch()?.path));
  protected readonly metadataEditable = computed(() =>
    !this.finishing() && (this.currentBatch()?.state === 'GENERATED' || this.currentBatch()?.state === 'EDITING'));
  protected readonly selectedObjectHasImage = computed(() => {
    const selectedObject = this.selectedObject();

    return selectedObject !== null && this.isPageObject(selectedObject);
  });
  viewType: ObjectViewType = 'images';
  private selectionAnchorIndex = -1;

  constructor() {
    effect(onCleanup => {
      const batchId = this.batchId();
      const objects = this.objects();
      if (batchId === null) return;
      const selectedId = untracked(this.selectedObject)?.uuid;
      const metadata = untracked(this.metadata);
      this.thumbnailMetadata.set(metadata ? new Map([[metadata.uuid.replace(/^uuid:/, ''), metadata.mods]]) : new Map());
      const subscription = from(objects.filter(object => !this.isPageObject(object) && object.uuid !== selectedId)).pipe(
        mergeMap(object => this.api.getObjectMetadata(batchId, object.uuid).pipe(
          map(metadata => ({ id: object.uuid.replace(/^uuid:/, ''), mods: metadata.mods })),
          catchError(() => EMPTY),
        ), 4),
      ).subscribe(({ id, mods }) => this.thumbnailMetadata.update(values => new Map([...values, [id, mods]])));
      onCleanup(() => subscription.unsubscribe());
    });
  }

  ngOnInit(): void {
    const batchId = this.parseBatchId(this.route.snapshot.paramMap.get('batchId'));

    if (batchId === null) {
      this.error.set(this.translator.instant('batchDetail.error.invalidBatchId'));
      return;
    }

    this.batchId.set(batchId);
    this.loadBatchInfo(batchId);
    this.loadObjects(batchId);
  }

  ngOnDestroy(): void {
    this.revokeImageUrl();
  }

  setViewType(type: ObjectViewType): void {
    if (this.pendingChanges() || this.anySaving()) return;
    if (type === 'pages') {
      if (!this.objectPagesParent()) {
        const object = this.selectedObject();
        if (!object || !this.canViewObjectPages()) return;
        this.objectPagesParent.set({ object, label: this.selectedObjectLabel() });
      }
    } else {
      this.objectPagesParent.set(null);
    }
    if (type !== 'structure' && type !== 'pages') this.treeSelection.set(null);
    this.selectionAnchorIndex = -1;
    this.viewType = type;
  }

  canLeave(): boolean { return !this.pendingChanges() && !this.anySaving(); }
  protected beforeUnload(event: BeforeUnloadEvent): void {
    if (this.canLeave()) return;
    event.preventDefault();
    event.returnValue = '';
  }
  protected canSavePending(): boolean {
    if (this.anySaving()) return false;
    if (this.structureDirty()) return this.metadataEditable() && !this.objectsPanelLocked();
    if (this.bulkDirty()) return (this.bulkObjectEditor ?? this.bulkEditor)?.canSave() ?? false;
    return this.metadataDirty() && this.metadataEditable() && this.metadataFormValid() && !this.loadingMetadata();
  }
  protected savePending(): void {
    if (!this.canSavePending()) return;
    if (this.structureDirty()) this.structureEditor()?.save();
    else if (this.bulkDirty()) (this.bulkObjectEditor ?? this.bulkEditor)?.save();
    else this.saveMetadata();
  }
  protected refreshMetadata(): void {
    if (this.anySaving() || this.structurePending() || this.loadingMetadata()) return;
    if (this.isBulkPageSelection() || this.isBulkObjectSelection()) { (this.bulkObjectEditor ?? this.bulkEditor)?.reload(); return; }
    const batchId = this.batchId();
    const object = this.selectedObject();
    if (batchId !== null && object) {
      this.metadataError.set(null);
      this.loadObjectMetadata(batchId, object.uuid);
    }
  }

  protected retryBatch(): void {
    const batch = this.currentBatch();
    if (batch?.batchId == null || this.retrying() || (batch.state !== 'FAILED' && batch.state !== 'STOPPED')) return;
    this.retrying.set(true);
    this.error.set(null);
    this.api.restartBatch(batch.batchId).pipe(finalize(() => this.retrying.set(false))).subscribe({
      next: updated => { this.appState.setCurrentBatch(updated); },
      error: (error: unknown) => this.error.set(this.describeError(error)),
    });
  }

  protected downloadBatch(): void {
    const batch = this.currentBatch();
    if (batch?.batchId == null || !this.canDownload()) return;
    const batchId = batch.batchId;
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    const timestamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
      + `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const folder = this.pathName(batch.path).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');
    const filename = `${batchId}-${timestamp}-${folder}.json`;
    this.downloading.set(true);
    this.downloadError.set(null);
    this.api.downloadBatch(batchId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.downloading.set(false)),
    ).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: () => this.downloadError.set(this.translator.instant('batchDownload.error')),
    });
  }

  protected finishBatch(): void {
    const batchId = this.currentBatch()?.batchId;
    if (batchId == null || !this.canFinish()) return;
    this.confirmingFinish.set(true);
    this.dialog.open<FinishBatchDialog, void, boolean>(FinishBatchDialog, {
      width: '520px', maxWidth: '95vw', role: 'alertdialog',
      ariaLabelledBy: 'finish-batch-title', ariaDescribedBy: 'finish-batch-description',
      autoFocus: '.cancel-finish',
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      this.confirmingFinish.set(false);
      if (confirmed === true && this.currentBatch()?.batchId === batchId && this.canFinish()) this.submitFinish();
    });
  }

  private submitFinish(): void {
    const batch = this.currentBatch();
    if (batch?.batchId == null || !this.canFinish()) return;
    this.finishing.set(true);
    this.finishSucceeded.set(false);
    this.error.set(null);
    this.api.finishBatch(batch.batchId).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.finishing.set(false))).subscribe({
      next: () => {
        this.appState.setCurrentBatch({ ...batch, state: 'EDITED' });
        this.finishSucceeded.set(true);
        this.structureRevision.update(value => value + 1);
      },
      error: (error: unknown) => this.error.set(apiErrorMessage(error) ?? this.translator.instant('batchFinish.error')),
    });
  }

  protected refreshObjects(): void {
    if (this.anySaving()) return;
    if (this.structureDirty()) { this.structureEditor()?.refresh(); return; }
    if (this.formDirty()) { this.refreshMetadata(); return; }
    this.structureRevision.update(value => value + 1);
    const batchId = this.batchId();

    if (batchId !== null) {
      this.loadBatchInfo(batchId);
      this.loadObjects(batchId);
    }
  }

  protected selectObject(object: ObjectInfo, event?: Event, visibleObjects?: readonly ObjectInfo[]): void {
    if (this.objectsPanelLocked() || this.structurePending()) return;
    this.treeSelection.set(null);
    const batchId = this.batchId();

    if (batchId === null) {
      return;
    }

    const objects = visibleObjects ?? this.objects();
    const index = objects.findIndex((item) => item.uuid === object.uuid);
    let selection = new Set(this.selectedObjectIds());

    const modifierEvent = event as MouseEvent | KeyboardEvent | undefined;
    if (modifierEvent?.ctrlKey || modifierEvent?.metaKey) {
      if (selection.has(object.uuid)) {
        selection.delete(object.uuid);
      } else {
        selection.add(object.uuid);
      }
      this.selectionAnchorIndex = index;
    } else if (modifierEvent?.shiftKey && this.selectionAnchorIndex >= 0 && index >= 0) {
      selection = new Set<string>();
      const from = Math.min(this.selectionAnchorIndex, index);
      const to = Math.max(this.selectionAnchorIndex, index);
      for (let current = from; current <= to; current += 1) {
        selection.add(objects[current].uuid);
      }
      window.getSelection()?.removeAllRanges();
    } else {
      selection = new Set([object.uuid]);
      this.selectionAnchorIndex = index;
    }

    this.selectedObjectIds.set(selection);
    if (!selection.has(object.uuid)) {
      const fallback = [...objects].reverse().find((item) => selection.has(item.uuid));
      if (fallback) {
        this.activateObject(batchId, fallback);
      } else {
        this.clearActiveObject();
      }
      return;
    }

    this.activateObject(batchId, object);
  }

  private activateObject(batchId: number, object: ObjectInfo): void {
    this.sourceEvidence.set(null);
    this.selectedObject.set(object);
    this.metadata.set(null);
    this.metadataRows.set([]);
    this.metadataDirty.set(false);
    this.metadataError.set(null);

    if (!this.imagePinned()) {
      this.showObjectImage(batchId, object);
    }

    this.loadObjectMetadata(batchId, object.uuid);
  }

  protected selectTreeObjects(objects: readonly ObjectInfo[]): void {
    if (this.objectsPanelLocked() || this.structurePending()) return;
    this.treeSelection.set(objects);
    this.selectedObjectIds.set(new Set(objects.map(object => object.uuid)));
    const object = objects.at(-1);
    const batchId = this.batchId();
    if (object && batchId !== null) this.activateObject(batchId, object);
    else this.clearActiveObject();
  }

  protected showSource(source: SourceEvidence): void {
    const batchId = this.batchId();
    if (batchId === null) return;
    const page = this.objects().find(object => object.uuid.replace(/^uuid:/, '') === source.pageId)
      ?? { uuid: source.pageId, model: 'page' };
    this.imagePinned.set(false);
    this.showObjectImage(batchId, page);
    this.sourceEvidence.set(source);
  }

  protected toggleImagePin(): void {
    if (this.imagePinned()) {
      this.imagePinned.set(false);

      const batchId = this.batchId();
      const selectedObject = this.selectedObject();
      if (batchId !== null && selectedObject !== null) {
        this.showObjectImage(batchId, selectedObject);
      }
      return;
    }

    if (this.imageUrl() !== null) {
      this.imagePinned.set(true);
    }
  }

  protected selectObjectFromKeyboard(event: Event, object: ObjectInfo): void {
    event.preventDefault();
    this.selectObject(object, event);
  }

  protected isSelectedObject(object: ObjectInfo): boolean {
    return this.selectedObjectIds().has(object.uuid);
  }

  protected refreshAfterStructureSave(): void {
    const batchId = this.batchId();
    if (batchId !== null) { this.loadBatchInfo(batchId); this.loadObjects(batchId); }
  }

  protected refreshAfterBulkSave(): void {
    const batchId = this.batchId();
    if (batchId !== null) {
      this.loadObjects(batchId);
    }
  }

  protected confidenceRowClass(percentage: number | null | undefined, counts?: ObjectInfo['provenanceCounts']): string {
    return confidenceRowClass(percentage, counts);
  }

  protected confidenceHint(object: ObjectInfo | null): string {
    return `${this.translator.instant('batchDetail.field.confidence')}: ${this.formatObjectConfidence(object)}\n${this.objectProvenanceSummary(object, '\n')}`;
  }

  protected thumbnailHint(object: ObjectInfo): string {
    const fields: readonly NonNullable<ObjectElementInfo['field']>[] = this.isPageObject(object)
      ? ['pageType', 'pageNumber', 'side', 'pageIndex', 'genre']
      : ['title'];
    return [
      `${this.translator.instant('batchDetail.field.model')}: ${this.translator.instant(this.objectModelKey(object.model, object.uuid))}`,
      ...fields.map(field => `${this.translator.instant(`metadata.field.${field}`)}: ${field === 'title' ? this.thumbnailLabel(object) : this.translator.instant(this.objectElementValueKey(object, field))}`),
      `${this.translator.instant('metadata.field.uuid')}: ${object.uuid}`,
      '',
      this.confidenceHint(object),
    ].join('\n');
  }

  protected thumbnailLabel(object: ObjectInfo): string {
    return this.thumbnailLabels().get(object.uuid.replace(/^uuid:/, '')) ?? `uuid:${object.uuid.replace(/^uuid:/, '')}`;
  }

  protected updateNdkMetadata(edit: NdkEdit): void {
    if (edit.dirty) this.sourceEvidence.set(null);
    this.metadataDraft.set(edit.mods);
    this.metadataDirty.set(edit.dirty);
    this.metadataFormValid.set(edit.valid);
    this.metadataError.set(null);
  }

  protected saveMetadata(): void {
    const batchId = this.batchId();
    const selectedObject = this.selectedObject();
    const metadata = this.metadata();

    if (
      batchId === null ||
      selectedObject === null ||
      metadata === null ||
      !this.metadataDirty() ||
      !this.metadataEditable() ||
      !this.metadataFormValid() ||
      this.formPanelLocked() ||
      this.loadingMetadata() ||
      this.savingMetadata()
    ) {
      return;
    }

    if (this.metadataRows().some(row => row.edited && row.field === 'pageIndex'
        && row.editedValue !== null && (!/^\d+$/.test(row.editedValue ?? '') || Number(row.editedValue) < 1))) {
      this.metadataError.set(this.translator.instant('batchDetail.error.invalidPageIndex'));
      return;
    }

    let mods: string;
    try {
      mods = this.metadataDraft() ?? writeModsMetadata(metadata.mods, this.metadataRows());
    } catch (error: unknown) {
      this.metadataError.set(error instanceof Error ? error.message : this.describeError(error));
      return;
    }
    this.savingMetadata.set(true);
    this.metadataError.set(null);

    this.api
      .updateObjectMetadata({
        batchId,
        pid: selectedObject.uuid,
        metadata: { uuid: metadata.uuid, model: metadata.model, mods },
      })
      .pipe(finalize(() => this.savingMetadata.set(false)))
      .subscribe({
        next: (updatedMetadata) => {
          if (this.selectedObject()?.uuid !== selectedObject.uuid) {
            return;
          }

          this.setMetadata(updatedMetadata);
          this.metadataDirty.set(false);
          this.refreshObjectsAfterMetadataSave(batchId, selectedObject.uuid);
        },
        error: (error: unknown) => {
          if (this.selectedObject()?.uuid === selectedObject.uuid) {
            this.metadataError.set(this.describeError(error));
          }
        },
      });
  }

  protected formatConfidence(percentage: string | number | null | undefined): string {
    const parsedPercentage = this.parsePercentage(percentage);

    if (parsedPercentage === null) {
      return '-';
    }

    return `${this.percentFormatter.format(parsedPercentage * 100)} %`;
  }

  protected isPageObject(object: ObjectInfo): boolean {
    return object.model.toLowerCase() === 'page';
  }

  protected displayObjectValue(value: string | number | null | undefined): string {
    if (value === null || value === undefined || value === '') {
      return '-';
    }

    return String(value);
  }

  protected objectElementValue(
    object: ObjectInfo,
    field: ObjectElementInfo['field'],
  ): string | number | null | undefined {
    return object.elementsInfoResponse?.find((element) => element.field === field)?.value;
  }

  protected objectElementValueKey(
    object: ObjectInfo,
    field: ObjectElementInfo['field'],
  ): string {
    const value = this.objectElementValue(object, field);
    if (typeof value === 'string') {
      const code = value ? value[0].toLowerCase() + value.slice(1) : value;
      if (field === 'pageType' && this.pageTypeOptions.includes(code)) return `proarc.pageType.${code}`;
      if (field === 'side' && this.sideOptions.includes(value)) return `proarc.page.positions.${value}`;
    }
    return metadataValueKey(field, value);
  }

  protected thumbnailPageTypeLabel(label: string, object: ObjectInfo): string {
    const value = this.objectElementValue(object, 'pageType');
    if (typeof value !== 'string' || !value) return label;
    const code = value[0].toLowerCase() + value.slice(1);
    const suffix = ' (' + code + ')';
    return label.endsWith(suffix) ? label.slice(0, -suffix.length) : label;
  }

  protected isRepresentativePage(object: ObjectInfo): boolean {
    return this.objectElementValue(object, 'genre') === 'reprePage';
  }

  private loadObjects(batchId: number): void {
    this.loadingObjects.set(true);
    this.error.set(null);

    forkJoin({ objects: this.api.listObjects(batchId), structure: this.api.getBatchStructure(batchId) })
      .pipe(finalize(() => this.loadingObjects.set(false)))
      .subscribe({
        next: ({ objects, structure }) => {
          this.structureElements.set(structure.elements);
          this.objects.set(objects);
          const selection = this.treeSelection();
          if (selection !== null) {
            const refreshed = selection.flatMap(selected => objects.filter(object => object.uuid.replace(/^uuid:/, '') === selected.uuid.replace(/^uuid:/, '')));
            this.treeSelection.set(refreshed.length ? refreshed : null);
            this.selectedObjectIds.set(new Set(refreshed.map(object => object.uuid)));
          }
          this.selectInitialObject(objects);
        },
        error: (error: unknown) => {
          this.objects.set([]);
          this.clearSelectedObject();
          this.error.set(this.describeError(error));
        },
      });
  }

  private loadBatchInfo(batchId: number): void {
    this.api.listBatches({ batchId, size: 1 }).subscribe({
      next: (response) => {
        const batch = response.data.find((item) => item.batchId === batchId);

        if (batch) {
          this.appState.setCurrentBatch(batch);
        }
      },
      error: () => {
        // Batch objects can still be reviewed if the summary lookup fails.
      },
    });
  }

  private refreshObjectsAfterMetadataSave(batchId: number, selectedUuid: string): void {
    const scrollState = this.captureObjectsScroll();

    this.loadingObjects.set(true);
    this.error.set(null);

    this.api
      .listObjects(batchId)
      .pipe(finalize(() => this.loadingObjects.set(false)))
      .subscribe({
        next: (objects) => {
          this.objects.set(objects);

          const selectedObject = objects.find((object) => object.uuid === selectedUuid);
          if (selectedObject) {
            this.selectedObject.set(selectedObject);
          } else {
            this.selectInitialObject(objects);
          }

          this.restoreObjectsScroll(scrollState);
        },
        error: (error: unknown) => {
          this.error.set(this.describeError(error));
          this.restoreObjectsScroll(scrollState);
        },
      });
  }

  private selectInitialObject(objects: readonly ObjectInfo[]): void {
    const availableIds = new Set(objects.map((object) => object.uuid));
    const selection = new Set(
      [...this.selectedObjectIds()].filter((uuid) => availableIds.has(uuid)),
    );
    const selectedUuid = this.selectedObject()?.uuid;
    const selectedObject =
      objects.find((object) => object.uuid === selectedUuid && selection.has(object.uuid)) ??
      objects.find((object) => selection.has(object.uuid)) ??
      objects[0];

    if (selectedObject) {
      if (selection.size === 0) {
        selection.add(selectedObject.uuid);
      }
      this.selectedObjectIds.set(selection);
      this.selectionAnchorIndex = objects.findIndex((object) => object.uuid === selectedObject.uuid);
      const batchId = this.batchId();
      if (batchId !== null) {
        this.activateObject(batchId, selectedObject);
      }
      return;
    }

    this.clearSelectedObject();
  }

  public getThumbUrl(pid: string) {
    const batchId = this.batchId();

    return batchId === null ? '' : this.api.getObjectImageUrl(batchId, pid, 'thumbnail');
  }

  private loadObjectImage(batchId: number, pid: string): void {
    this.loadingImage.set(true);

    this.api
      .getObjectImage(batchId, pid)
      .pipe(
        finalize(() => {
          if (this.imageObject()?.uuid === pid) {
            this.loadingImage.set(false);
          }
        }),
      )
      .subscribe({
        next: (image) => {
          if (this.imageObject()?.uuid !== pid) {
            return;
          }

          this.revokeImageUrl();
          this.imageUrl.set(URL.createObjectURL(image));
        },
        error: (error: unknown) => {
          if (this.imageObject()?.uuid !== pid) {
            return;
          }

          this.imageError.set(this.describeError(error));
        },
      });
  }

  private loadObjectMetadata(batchId: number, pid: string): void {
    this.loadingMetadata.set(true);

    this.api
      .getObjectMetadata(batchId, pid)
      .pipe(
        finalize(() => {
          if (this.selectedObject()?.uuid === pid) {
            this.loadingMetadata.set(false);
          }
        }),
      )
      .subscribe({
        next: (metadata) => {
          if (this.selectedObject()?.uuid === pid) {
            this.setMetadata(metadata);
            this.metadataDirty.set(false);
          }
        },
        error: (error: unknown) => {
          if (this.selectedObject()?.uuid === pid) {
            this.metadataError.set(this.describeError(error));
          }
        },
      });
  }

  private clearSelectedObject(): void {
    this.treeSelection.set(null);
    this.selectedObjectIds.set(new Set());
    this.selectionAnchorIndex = -1;
    this.clearActiveObject();
  }

  private clearActiveObject(): void {
    this.sourceEvidence.set(null);
    this.selectedObject.set(null);
    this.imageObject.set(null);
    this.imagePinned.set(false);
    this.metadata.set(null);
    this.metadataRows.set([]);
    this.metadataDirty.set(false);
    this.savingMetadata.set(false);
    this.imageError.set(null);
    this.metadataError.set(null);
    this.loadingImage.set(false);
    this.loadingMetadata.set(false);
    this.revokeImageUrl();
  }

  private showObjectImage(batchId: number, object: ObjectInfo): void {
    this.sourceEvidence.set(null);
    this.imageObject.set(this.isPageObject(object) ? object : null);
    this.imageError.set(null);
    this.loadingImage.set(false);
    this.revokeImageUrl();

    if (this.isPageObject(object)) {
      this.loadObjectImage(batchId, object.uuid);
    }
  }

  private parseBatchId(value: string | null): number | null {
    if (value === null || value.trim() === '') {
      return null;
    }

    const batchId = Number(value);
    return Number.isInteger(batchId) && batchId >= 0 ? batchId : null;
  }

  private describeError(error: unknown): string {
    const message = apiErrorMessage(error);
    if (message) return message;
    if (error instanceof HttpErrorResponse) {
      if (typeof error.error === 'string' && error.error.trim()) {
        return error.error;
      }

      return error.message;
    }

    return this.translator.instant('batchDetail.error.loadObjects');
  }

  private revokeImageUrl(): void {
    const imageUrl = this.imageUrl();

    if (imageUrl !== null) {
      URL.revokeObjectURL(imageUrl);
      this.imageUrl.set(null);
    }
  }

  private parsePercentage(value: string | number | null | undefined): number | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const percentage = Number(value);
    return Number.isFinite(percentage) && percentage >= 0 && percentage <= 1 ? percentage : null;
  }

  protected formatObjectConfidence(object: ObjectInfo | null): string {
    if (!object) return '-';
    if (this.parsePercentage(object.percentage) !== null) return this.formatConfidence(object.percentage);
    const actions = Object.entries(object.provenanceCounts ?? {}).filter(([, count]) => (count ?? 0) > 0);
    const action = actions.length === 1 ? actions[0][0] : actions.length > 1 ? 'mixed' : 'unknown';
    return this.translator.instant(`batchDetail.provenance.${action}`);
  }

  protected objectProvenanceSummary(object: ObjectInfo | null, separator = ', '): string {
    const actions = Object.entries(object?.provenanceCounts ?? {}).filter(([, count]) => (count ?? 0) > 0);
    if (actions.length === 0) return this.translator.instant('batchDetail.provenance.unknown');
    return actions.map(([action, count]) => `${this.translator.instant(`batchDetail.provenance.${action}`)}: ${count}`).join(separator);
  }

  private setMetadata(metadata: MetadataResponse): void {
    if (!this.isPageObject(metadata)) {
      this.thumbnailMetadata.update(values => new Map([...values, [metadata.uuid.replace(/^uuid:/, ''), metadata.mods]]));
    }
    this.metadataRevision.update(value => value + 1);
    this.metadataDraft.set(null);
    this.metadataFormValid.set(true);
    this.metadata.set(metadata);
    try {
      this.metadataRows.set(readModsMetadata(metadata.mods, metadata.model));
    } catch (error: unknown) {
      this.metadataRows.set([]);
      this.metadataError.set(error instanceof Error ? error.message : this.describeError(error));
    }
  }

  private pathName(path: BatchInfo['path']): string {
    const normalizedPath = path?.trim().replace(/[\\/]+$/, '');

    if (!normalizedPath) {
      return '-';
    }

    return normalizedPath.split(/[\\/]/).pop() || normalizedPath;
  }

  private captureObjectsScroll(): { left: number; top: number } {
    const element = this.objectsScroll?.nativeElement;

    return {
      left: element?.scrollLeft ?? 0,
      top: element?.scrollTop ?? 0,
    };
  }

  private restoreObjectsScroll(scrollState: { left: number; top: number }): void {
    window.setTimeout(() => {
      const element = this.objectsScroll?.nativeElement;

      if (element) {
        element.scrollLeft = scrollState.left;
        element.scrollTop = scrollState.top;
      }
    });
  }
}
