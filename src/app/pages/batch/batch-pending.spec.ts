import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { EMPTY, firstValueFrom, of, Subject } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { Batch } from './batch';
import { AppStateService } from '../../services/app-state.service';
import { MetadataResponse, MetacheckApiService, ObjectInfo, UpdateObjectMetadataForm } from '../../services/metacheck-api.service';

const XML = '<mods xmlns="http://www.loc.gov/mods/v3"><titleInfo ID="T"><title>Original</title></titleInfo></mods>';

describe('pending edit panels', () => {
  function setup(model = 'volume', hierarchy?: string, pages: readonly ObjectInfo[] = []) {
    const pending = new Subject<MetadataResponse>();
    const finishResponses: Subject<{ message: string }>[] = [];
    const downloads: { batchId: number; response: Subject<Blob> }[] = [];
    let reads = 0;
    let writes = 0;
    const savedMetadata: UpdateObjectMetadataForm[] = [];
    const pagesRequested: string[] = [];
    TestBed.configureTestingModule({
      imports: [Batch], providers: [
        provideRouter([]), provideTranslateService({ lang: 'en', fallbackLang: 'en' }),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ batchId: '1' }) } } },
        { provide: MetacheckApiService, useValue: {
          listBatches: () => of({ data: [{ batchId: 1, state: 'GENERATED', path: 'batch' }] }),
          finishBatch: () => {
            const response = new Subject<{ message: string }>();
            finishResponses.push(response);
            return response;
          },
          downloadBatch: (batchId: number) => {
            const response = new Subject<Blob>();
            downloads.push({ batchId, response });
            return response;
          },
          listObjects: () => of([{ uuid: 'root', model }, ...pages]),
          getObjectPages: (_batchId: number, pid: string) => { pagesRequested.push(pid); return of(pages); },
          getObjectImage: () => EMPTY,
          getObjectImageUrl: () => '',
          getBatchStructure: () => of({ revision: 'r1', elements: [
            { id: 'root', type: model, hierarchy, parent_id: null, allowedChildren: ['chapter'], canDelete: false },
            { id: 'c1', type: 'chapter', parent_id: 'root', allowedChildren: [], canDelete: true },
            { id: 'c2', type: 'chapter', parent_id: 'root', allowedChildren: [], canDelete: true },
          ] }),
          getObjectMetadata: (_batchId: number, pid: string) => {
            reads++;
            return of({ uuid: pid, model: pages.find(page => page.uuid === pid)?.model ?? model, mods: XML });
          },
          updateObjectMetadata: (form: UpdateObjectMetadataForm) => { writes++; savedMetadata.push(form); return pending; },
        } },
      ],
    });
    TestBed.inject(AppStateService).setCurrentBatch({ batchId: 1, state: 'GENERATED', path: 'batch' });
    const fixture = TestBed.createComponent(Batch);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, element, pending, finishResponses, downloads, savedMetadata, pagesRequested, counts: () => ({ reads, writes }) };
  }
  function editTitle(element: HTMLElement, value: string) {
    const input = element.querySelector<HTMLInputElement>('[data-definition="titleInfo/title"] input')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  for (const model of ['chapter', 'article']) {
    it(`offers page previews for a selected ${model} and preserves its metadata`, async () => {
      const { fixture, element } = setup(model);
      await fixture.whenStable();
      fixture.detectChanges();
      const toggle = element.querySelector<HTMLButtonElement>('mat-button-toggle[value=pages] button')!;
      expect(toggle.disabled).toBe(false);
      toggle.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(element.querySelector('app-object-pages')).not.toBeNull();
      expect(element.querySelector('app-ndk-editor')).not.toBeNull();
      expect(fixture.componentInstance['metadata']()?.model).toBe(model);
    });
  }

  it('disables page previews for other models', () => {
    const { element } = setup('volume');
    expect(element.querySelector<HTMLButtonElement>('mat-button-toggle[value=pages] button')!.disabled).toBe(true);
  });

  it('opens a filtered thumbnail and keeps the chapter filter while selecting pages', async () => {
    const pages: ObjectInfo[] = [
      { uuid: 'page-1', model: 'page', percentage: 85, elementsInfoResponse: [{ field: 'pageNumber', value: 'II' }] },
      { uuid: 'page-2', model: 'page' },
    ];
    const { fixture, element, pagesRequested } = setup('chapter', undefined, pages);
    await fixture.whenStable();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=pages] button')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const tiles = element.querySelectorAll<HTMLButtonElement>('app-object-pages .app-img-tile');
    expect(tiles).toHaveLength(2);
    expect(tiles[0].querySelector('app-confidence-indicator')).not.toBeNull();
    expect(tiles[0].querySelector('.app-img-page-info')?.textContent).toContain('II');
    tiles[0].click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance['metadata']()?.uuid).toBe('page-1');
    expect(fixture.componentInstance['imageObject']()?.uuid).toBe('page-1');
    expect(tiles[0].getAttribute('aria-pressed')).toBe('true');
    expect(element.querySelector('app-object-pages h3')?.textContent).toBe('Original');
    tiles[1].click();
    fixture.detectChanges();
    expect(fixture.componentInstance['selectedObject']()?.uuid).toBe('page-2');
    expect(element.querySelectorAll('app-object-pages .app-img-tile')).toHaveLength(2);
    expect(pagesRequested).toEqual(['root']);
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=images] button')!.click();
    fixture.detectChanges();
    expect(element.querySelector('app-object-pages')).toBeNull();
    expect(element.querySelectorAll('.app-img-tile')).toHaveLength(3);
  });

  it('prevents duplicate downloads, reports failures and allows retrying after completion', async () => {
    const { fixture, element, downloads } = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    const button = element.querySelector<HTMLButtonElement>('.download-batch')!;
    expect(button.disabled).toBe(false);
    button.click();
    fixture.detectChanges();
    expect(downloads).toHaveLength(1);
    expect(downloads[0].batchId).toBe(1);
    expect(button.disabled).toBe(true);
    button.click();
    expect(downloads).toHaveLength(1);
    downloads[0].response.error(new Error('Download failed'));
    fixture.detectChanges();
    expect(button.disabled).toBe(false);
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('batchDownload.error');
    TestBed.inject(AppStateService).setCurrentBatch({ batchId: 1, state: 'EDITED', path: 'batch' });
    fixture.detectChanges();
    button.click();
    fixture.detectChanges();
    expect(downloads).toHaveLength(2);
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(TestBed.inject(AppStateService).currentBatch()?.state).toBe('EDITED');
  });

  it('blocks downloading while the editor has unsaved changes', async () => {
    const { fixture, element, downloads } = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    editTitle(element, 'Unsaved title');
    await fixture.whenStable();
    fixture.detectChanges();
    const button = element.querySelector<HTMLButtonElement>('.download-batch')!;
    expect(button.disabled).toBe(true);
    button.click();
    expect(downloads).toHaveLength(0);
  });

  it('saves the XML draft through the metadata action and blocks saving malformed XML', async () => {
    const { fixture, element, pending, savedMetadata } = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=xml] button')!.click();
    fixture.detectChanges();
    const textarea = element.querySelector<HTMLTextAreaElement>('app-xml-editor textarea')!;
    textarea.value = '<mods>';
    textarea.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
    const save = element.querySelector<HTMLButtonElement>('.save-metadata-button')!;
    expect(save.disabled).toBe(true);
    save.click();
    expect(savedMetadata).toHaveLength(0);
    const xml = XML.replace('Original', 'XML title');
    textarea.value = xml;
    textarea.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(save.disabled).toBe(false);
    save.click();
    fixture.detectChanges();
    expect(savedMetadata).toEqual([{ batchId: 1, pid: 'root', metadata: { uuid: 'root', model: 'volume', mods: xml } }]);
    expect(textarea.readOnly).toBe(true);
    expect(save.disabled).toBe(true);
    pending.next({ uuid: 'root', model: 'volume', mods: xml });
    pending.complete();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(textarea.value).toBe(xml);
    expect(textarea.readOnly).toBe(false);
    expect(save.disabled).toBe(true);
    expect(element.querySelector<HTMLButtonElement>('.finish-batch')!.disabled).toBe(false);
  });

  it('selects the periodical title form from structure even in the image view', async () => {
    const { fixture, element } = setup('title', 'periodical');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.querySelector('app-batch-structure')).toBeNull();
    expect(element.querySelector('.ndk-profile strong')?.textContent).toBe('proarc.model.model:ndkperiodical');
    expect(element.querySelector('[data-definition="titleInfo/title"] input')).not.toBeNull();
  });
  async function confirmReview(fixture: ComponentFixture<Batch>) {
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain('batchFinish.confirmWarning');
    const closed = firstValueFrom(TestBed.inject(MatDialog).openDialogs[0].afterClosed());
    document.querySelector<HTMLButtonElement>('.confirm-finish')!.click();
    await closed;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('does not send the review request until confirmed and allows cancelling the dialog', async () => {
    const { fixture, element, finishResponses } = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    const finish = element.querySelector<HTMLButtonElement>('.finish-batch')!;
    finish.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(finishResponses).toHaveLength(0);
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain('batchFinish.hint');
    expect(finish.disabled).toBe(true);
    const closed = firstValueFrom(TestBed.inject(MatDialog).openDialogs[0].afterClosed());
    document.querySelector<HTMLButtonElement>('.cancel-finish')!.click();
    await closed;
    await fixture.whenStable();
    fixture.detectChanges();
    expect(finishResponses).toHaveLength(0);
    expect(finish.disabled).toBe(false);
    expect(TestBed.inject(AppStateService).currentBatch()?.state).toBe('GENERATED');
    expect(element.querySelector<HTMLInputElement>('[data-definition="titleInfo/title"] input')!.disabled).toBe(false);
  });

  it('finishes a saved batch once, locks editing during the request and switches to read-only after success', async () => {
    const { fixture, element, finishResponses } = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    const finish = element.querySelector<HTMLButtonElement>('.finish-batch')!;
    expect(finish.disabled).toBe(false);
    finish.click();
    expect(finishResponses).toHaveLength(0);
    await confirmReview(fixture);
    fixture.detectChanges();
    finish.click();
    expect(finishResponses).toHaveLength(1);
    expect(finish.disabled).toBe(true);
    expect(fixture.componentInstance.canLeave()).toBe(false);
    const areas = element.querySelectorAll('as-split-area');
    expect(areas[0].hasAttribute('inert')).toBe(true);
    expect(areas[1].hasAttribute('inert')).toBe(true);
    expect(areas[2].hasAttribute('inert')).toBe(false);
    finishResponses[0].next({ message: 'Batch was marked as done.' });
    finishResponses[0].complete();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(TestBed.inject(AppStateService).currentBatch()?.state).toBe('EDITED');
    expect(element.querySelector('.finish-batch')).toBeNull();
    expect(element.querySelector('.batch-header-actions .batch-edit-completed')?.textContent).toContain('batchFinish.completed');
    expect(element.querySelector('.finish-success')?.textContent).toContain('batchFinish.success');
    expect(element.querySelector<HTMLInputElement>('[data-definition="titleInfo/title"] input')!.disabled).toBe(true);
    expect(fixture.componentInstance.canLeave()).toBe(true);
  });

  it('does not finish while a form or tree has unsaved changes', async () => {
    const { fixture, element, pending, finishResponses } = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    editTitle(element, 'Changed');
    await fixture.whenStable();
    fixture.detectChanges();
    const finish = element.querySelector<HTMLButtonElement>('.finish-batch')!;
    expect(finish.disabled).toBe(true);
    finish.click();
    expect(finishResponses).toHaveLength(0);
    element.querySelector<HTMLButtonElement>('.save-metadata-button')!.click();
    fixture.detectChanges();
    expect(finish.disabled).toBe(true);
    pending.next({ uuid: 'root', model: 'volume', mods: XML.replace('Original', 'Changed') });
    pending.complete();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(finish.disabled).toBe(false);
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=structure] button')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.querySelectorAll('.node-actions').length).toBe(3);
    element.querySelectorAll<HTMLButtonElement>('.node-actions')[2].click();
    fixture.detectChanges();
    await fixture.whenStable();
    [...document.querySelectorAll<HTMLButtonElement>('button[mat-menu-item]')]
      .find(button => button.textContent?.includes('batchStructure.edit.up'))!.click();
    fixture.detectChanges();
    expect(finish.disabled).toBe(true);
    finish.click();
    expect(finishResponses).toHaveLength(0);
  });

  it('retains the editable state and permits another attempt if finishing fails', async () => {
    const { fixture, element, finishResponses } = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.finish-batch')!.click();
    await confirmReview(fixture);
    finishResponses[0].error(new Error('Finish failed'));
    fixture.detectChanges();
    expect(TestBed.inject(AppStateService).currentBatch()?.state).toBe('GENERATED');
    const finish = element.querySelector<HTMLButtonElement>('.finish-batch')!;
    expect(finish.disabled).toBe(false);
    expect(element.textContent).toContain('batchFinish.error');
    finish.click();
    await confirmReview(fixture);
    expect(finishResponses).toHaveLength(2);
  });

  it('greys only the object panel on form edits and refreshes even when server MODS is unchanged', async () => {
    const { fixture, element, counts } = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    editTitle(element, 'Changed');
    await fixture.whenStable();
    fixture.detectChanges();
    const areas = element.querySelectorAll('as-split-area');
    expect(areas[0].classList.contains('panel-muted')).toBe(true);
    expect(areas[0].hasAttribute('inert')).toBe(true);
    expect(areas[1].classList.contains('panel-muted')).toBe(false);
    expect(areas[2].classList.contains('panel-muted')).toBe(false);
    expect(areas[2].hasAttribute('inert')).toBe(false);
    expect(fixture.componentInstance.canLeave()).toBe(false);
    expect(element.querySelector('.pending-banner')).toBeNull();
    element.querySelector<HTMLButtonElement>('.refresh-metadata-button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(counts().reads).toBe(2);
    expect(element.querySelector<HTMLInputElement>('[data-definition="titleInfo/title"] input')!.value).toBe('Original');
    expect(areas[0].hasAttribute('inert')).toBe(false);
    expect(element.querySelector('.pending-banner')).toBeNull();
    expect(fixture.componentInstance.canLeave()).toBe(true);
  });
  it('greys only the form after a tree edit and keeps the image usable until Refresh discards the draft', async () => {
    const { fixture, element, counts } = setup();
    await fixture.whenStable();
    fixture.componentInstance.setViewType('structure');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.querySelectorAll('.node-actions').length).toBe(3);
    expect(element.querySelector('app-batch-structure .refresh-structure')).toBeNull();
    expect(element.querySelector<HTMLButtonElement>('.save-structure')!.disabled).toBe(true);
    expect(element.querySelector('.refresh-structure')?.closest('.app-toolbar')?.querySelector('mat-button-toggle[value=structure]')).not.toBeNull();
    element.querySelectorAll<HTMLButtonElement>('.node-actions')[2].click();
    fixture.detectChanges();
    await fixture.whenStable();
    [...document.querySelectorAll<HTMLButtonElement>('button[mat-menu-item]')]
      .find(button => button.textContent?.includes('batchStructure.edit.up'))!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    const areas = element.querySelectorAll('as-split-area');
    expect(areas[0].hasAttribute('inert')).toBe(false);
    expect(areas[1].classList.contains('panel-muted')).toBe(true);
    expect(areas[1].hasAttribute('inert')).toBe(true);
    expect(areas[2].classList.contains('panel-muted')).toBe(false);
    expect(areas[2].hasAttribute('inert')).toBe(false);
    expect(counts().writes).toBe(0);
    expect(fixture.componentInstance.canLeave()).toBe(false);
    fixture.componentInstance.setViewType('images');
    fixture.detectChanges();
    expect(element.querySelector('app-batch-structure')).not.toBeNull();
    expect(element.querySelector<HTMLButtonElement>('.save-structure')!.disabled).toBe(false);
    element.querySelector<HTMLButtonElement>('.refresh-structure')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.canLeave()).toBe(true);
    expect(areas[1].hasAttribute('inert')).toBe(false);
    expect([...element.querySelectorAll('[data-node-id]')].map(node => node.getAttribute('data-node-id'))).toEqual(['root','c1','c2']);
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=images] button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.querySelector('.refresh-structure')).toBeNull();
    expect(element.querySelector('.save-structure')).toBeNull();
  });

  it.each(['Saved title', ''])('saves the title draft "%s", including an empty required value, and keeps changes pending until success', async (title) => {
    const { fixture, element, pending, counts } = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    editTitle(element, title);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(counts().writes).toBe(0);
    expect(element.querySelector('.pending-banner')).toBeNull();
    const save = element.querySelector<HTMLButtonElement>('.save-metadata-button')!;
    expect(save.disabled).toBe(false);
    save.click();
    fixture.detectChanges();
    expect(counts().writes).toBe(1);
    expect(fixture.componentInstance.canLeave()).toBe(false);
    expect(element.querySelectorAll('as-split-area')[2].hasAttribute('inert')).toBe(false);
    pending.next({ uuid: 'root', model: 'volume', mods: XML.replace('Original', title) });
    pending.complete();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.querySelector('.pending-banner')).toBeNull();
    expect(fixture.componentInstance.canLeave()).toBe(true);
    expect(element.querySelector<HTMLInputElement>('[data-definition="titleInfo/title"] input')!.value).toBe(title);
  });

  it('saves a new publisher and creation date without requiring unrelated missing catalogue fields', async () => {
    const { fixture, element, counts } = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    // The full form exposes optional fields before they have a value.
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=full] button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('[data-definition="originInfo/agent"] .group-toggle')!.click();
    fixture.detectChanges();
    const publisher = element.querySelector<HTMLInputElement>('[data-definition="originInfo/agent/namePart/value"] input')!;
    publisher.value = 'test';
    publisher.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('[data-definition="originInfo/dateCreated"] .group-toggle')!.click();
    fixture.detectChanges();
    const date = element.querySelector<HTMLInputElement>('[data-definition="originInfo/dateCreated/value"] input')!;
    date.value = '2002';
    date.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
    const save = element.querySelector<HTMLButtonElement>('.save-metadata-button')!;
    expect(save.disabled).toBe(false);
    expect(element.querySelector('.pending-banner')).toBeNull();
    expect(element.querySelectorAll('as-split-area')[0].hasAttribute('inert')).toBe(true);
    save.click();
    fixture.detectChanges();
    expect(counts().writes).toBe(1);
  });
});
