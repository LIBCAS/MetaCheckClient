import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { EMPTY, of, Subject } from 'rxjs';
import { Batch } from './batch';
import { AppStateService } from '../../services/app-state.service';
import { MetadataResponse, MetacheckApiService, UpdateObjectMetadataBulkForm } from '../../services/metacheck-api.service';

describe('bulk editing from the structure tree', () => {
  function setup(model: 'page' | 'issue') {
    const response = new Subject<MetadataResponse[]>();
    const writes: UpdateObjectMetadataBulkForm[] = [];
    const nodes = ['one', 'two', 'three'];
    const objects = [{ uuid: 'uuid:root', model: 'title' }, ...[...nodes].reverse().map(id => ({ uuid: `uuid:${id}`, model }))];
    TestBed.configureTestingModule({
      imports: [Batch], providers: [
        provideRouter([]), provideTranslateService({ lang: 'en', fallbackLang: 'en' }),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ batchId: '1' }) } } },
        { provide: MetacheckApiService, useValue: {
          listBatches: () => of({ data: [{ batchId: 1, state: 'GENERATED' }] }),
          listObjects: () => of(objects),
          getBatchStructure: () => of({ elements: [
            { id: 'root', type: 'title', hierarchy: 'periodical', parent_id: null },
            ...nodes.map(id => ({ id, type: model, parent_id: 'root' })),
          ] }),
          getObjectMetadata: (_batchId: number, pid: string) => of({ uuid: pid, model: pid === 'uuid:root' ? 'title' : model, mods: null }),
          getObjectImage: () => EMPTY,
          getObjectImageUrl: () => '',
          updateObjectMetadataBulk: (update: UpdateObjectMetadataBulkForm) => { writes.push(update); return response; },
        } },
      ],
    });
    TestBed.inject(AppStateService).setCurrentBatch({ batchId: 1, state: 'GENERATED' });
    const fixture = TestBed.createComponent(Batch);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=structure] button')!.click();
    fixture.detectChanges();
    const select = (id: string, modifiers: MouseEventInit = {}) => {
      element.querySelector<HTMLButtonElement>(`[data-node-id="${id}"] .object`)!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, ...modifiers }));
      fixture.detectChanges();
    };
    const edit = (selector: string, value: string) => {
      const input = element.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      return input;
    };
    return { fixture, element, select, edit, writes, response };
  }

  it('opens page bulk editing, preserves tree order and locks the selection while edits are pending', async () => {
    const state = setup('page');
    state.select('one');
    state.select('three', { ctrlKey: true });
    await state.fixture.whenStable();
    state.fixture.detectChanges();
    expect(state.element.querySelector('app-bulk-page-edit')).not.toBeNull();
    state.edit('input[formControlName=pageIndex]', '10');
    await state.fixture.whenStable();
    state.fixture.detectChanges();
    expect(state.fixture.componentInstance.canLeave()).toBe(false);
    state.select('two');
    expect([...state.element.querySelectorAll('.object[aria-pressed=true]')].map(node => node.closest('li')?.getAttribute('data-node-id'))).toEqual(['one', 'three']);
    state.element.querySelector<HTMLButtonElement>('app-bulk-page-edit button[type=button]:last-child')!.click();
    expect(state.writes).toEqual([{ batchId: 1, updates: [
      { pid: 'uuid:one', metadata: { elementsInfoResponse: [{ field: 'pageIndex', edited: true, editedValue: '10' }] } },
      { pid: 'uuid:three', metadata: { elementsInfoResponse: [{ field: 'pageIndex', edited: true, editedValue: '11' }] } },
    ] }]);
    state.response.next([]);
    state.response.complete();
    await state.fixture.whenStable();
    state.fixture.detectChanges();
    expect(state.fixture.componentInstance.canLeave()).toBe(true);
  });

  it('bulk edits same-model logical objects, preserves failed drafts and returns to a single form', async () => {
    const state = setup('issue');
    state.select('one');
    state.select('three', { shiftKey: true });
    await state.fixture.whenStable();
    state.fixture.detectChanges();
    expect(state.element.querySelector('app-bulk-object-edit')).not.toBeNull();
    const input = state.edit('app-bulk-object-edit input[data-field=partNumber]', '7');
    state.element.querySelector<HTMLButtonElement>('.save-bulk-objects')!.click();
    expect(state.writes).toEqual([{ batchId: 1, updates: ['one', 'two', 'three'].map(id => ({
      pid: `uuid:${id}`, metadata: { elementsInfoResponse: [{ field: 'partNumber', edited: true, editedValue: '7' }] },
    })) }]);
    state.response.error(new Error('Failed'));
    await state.fixture.whenStable();
    state.fixture.detectChanges();
    expect(input.value).toBe('7');
    expect(state.element.querySelector('app-bulk-object-edit [role=alert]')).not.toBeNull();
    expect(state.fixture.componentInstance.canLeave()).toBe(false);
    state.element.querySelector<HTMLButtonElement>('.refresh-bulk-objects')!.click();
    await state.fixture.whenStable();
    state.fixture.detectChanges();
    expect(state.fixture.componentInstance.canLeave()).toBe(true);
    state.select('one');
    expect(state.element.querySelector('app-bulk-object-edit')).toBeNull();
    expect(state.element.querySelector('app-ndk-editor')).not.toBeNull();
  });
});
