import { structureRows } from './batch-structure';

describe('structureRows', () => {
  it('builds hierarchy in source sibling order even when parents follow children', () => {
    const rows = structureRows([
      { id: 'page2', type: 'page', parent_id: 'chapter' },
      { id: 'root', type: 'title', parent_id: null },
      { id: 'chapter', type: 'chapter', parent_id: 'root' },
      { id: 'page1', type: 'page', parent_id: 'chapter' },
    ]);
    expect(rows.map(row => row.element.id)).toEqual(['root', 'chapter', 'page2', 'page1']);
    expect(rows.map(row => row.depth)).toEqual([0, 1, 2, 2]);
    expect(rows[2].ancestors).toEqual(['root', 'chapter']);
  });

  it('keeps orphans and cycles visible without duplicating nodes', () => {
    const rows = structureRows([
      { id: 'orphan', type: 'page', parent_id: 'missing' },
      { id: 'a', type: 'chapter', parent_id: 'b' },
      { id: 'b', type: 'chapter', parent_id: 'a' },
    ]);
    expect(rows.map(row => row.element.id)).toEqual(['orphan', 'a', 'b']);
  });
});

import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { BatchStructureView } from './batch-structure';
import { BatchStructure, MetacheckApiService, ObjectInfo } from '../../services/metacheck-api.service';

describe('BatchStructureView', () => {
  function setup(metadata: Readonly<Record<string, string | null>> = {}) {
    const responses: Subject<BatchStructure>[] = [];
    const updates: BatchStructure[] = [];
    const savedResponses: Subject<BatchStructure>[] = [];
    TestBed.configureTestingModule({
      imports: [BatchStructureView],
      providers: [
        provideTranslateService({ lang: 'en', fallbackLang: 'en' }),
        { provide: MetacheckApiService, useValue: {
          getObjectMetadata: (_batchId: number, pid: string) => of({ uuid: pid, mods: metadata[pid] ?? null }),
          updateBatchStructure: (_batchId: number, structure: BatchStructure) => {
            updates.push(structure);
            const response = new Subject<BatchStructure>();
            savedResponses.push(response);
            return response;
          },
          getBatchStructure: () => {
            const response = new Subject<BatchStructure>();
            responses.push(response);
            return response;
          },
        } },
      ],
    });
    const fixture = TestBed.createComponent(BatchStructureView);
    fixture.componentRef.setInput('batchId', 42);
    fixture.componentRef.setInput('objects', [{ uuid: 'uuid:page', model: 'page' }]);
    fixture.componentRef.setInput('selectedIds', new Set(['uuid:page']));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, element, responses, updates, savedResponses };
  }

  it('loads, collapses and expands branches and selects the matching metadata object', () => {
    const { fixture, element, responses } = setup();
    expect(element.querySelector('[role="status"]')).not.toBeNull();
    responses[0].next({ elements: [
      { id: 'root', type: 'title', parent_id: null },
      { id: 'page', type: 'page', parent_id: 'root', pageIndex: 1 },
    ] });
    fixture.detectChanges();
    expect(element.querySelectorAll('li')).toHaveLength(2);
    const expander = element.querySelector<HTMLButtonElement>('.expander')!;
    expander.click();
    fixture.detectChanges();
    expect(expander.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelectorAll('li')).toHaveLength(1);
    expander.click();
    fixture.detectChanges();
    const selected: ObjectInfo[] = [];
    fixture.componentInstance.objectSelected.subscribe(object => selected.push(object));
    const page = element.querySelector<HTMLButtonElement>('.object.selected')!;
    expect(page.getAttribute('aria-pressed')).toBe('true');
    page.click();
    expect(selected).toEqual([{ uuid: 'uuid:page', model: 'page' }]);
  });

  it('uses the form model labels with inherited periodical hierarchy', () => {
    const { fixture, element, responses } = setup();
    responses[0].next({ elements: [
      { id: 'root', type: 'title', hierarchy: 'periodical', parent_id: null },
      { id: 'volume', type: 'volume', parent_id: 'root' },
      { id: 'issue', type: 'issue', parent_id: 'volume' },
      { id: 'page', type: 'page', parent_id: 'issue' },
    ] });
    fixture.detectChanges();
    expect([...element.querySelectorAll('.model')].map(node => node.textContent?.trim())).toEqual([
      'proarc.model.model:ndkperiodical',
      'proarc.model.model:ndkperiodicalvolume',
      'proarc.model.model:ndkperiodicalissue',
      'proarc.model.model:page',
    ]);
  });

  it('renders model-specific labels inline and UUIDs only for missing labels', async () => {
    const { fixture, element, responses } = setup({
      'uuid:root': '<mods xmlns="http://www.loc.gov/mods/v3"><titleInfo><title>Newspaper</title></titleInfo></mods>',
      volume: '<mods xmlns="http://www.loc.gov/mods/v3"><titleInfo><title>Newspaper</title><partNumber>12</partNumber></titleInfo><originInfo><dateIssued>1930</dateIssued></originInfo></mods>',
    });
    fixture.componentRef.setInput('objects', [
      { uuid: 'uuid:root', model: 'title' }, { uuid: 'volume', model: 'volume' },
      { uuid: 'uuid:page', model: 'page', elementsInfoResponse: [{ field: 'pageNumber', value: '5' }, { field: 'pageType', value: 'normalPage' }] },
    ]);
    responses[0].next({ elements: [
      { id: 'root', type: 'title', hierarchy: 'periodical', parent_id: null },
      { id: 'volume', type: 'volume', parent_id: 'root' },
      { id: 'page', type: 'page', parent_id: 'volume', pageIndex: 6 },
      { id: 'uuid:empty', type: 'article', parent_id: 'volume' },
    ] });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect([...element.querySelectorAll('.node-title')].map(node => node.textContent)).toEqual(['Newspaper', '1930, 12', '5']);
    expect([...element.querySelectorAll('.uuid')].map(node => node.textContent)).toEqual(['uuid:empty']);
    expect(element.querySelector('[data-node-id="page"] .object')?.textContent).not.toContain('6');
  });

  it('saves sibling reordering with the revision and refreshes the tree after success', async () => {
    const { fixture, element, responses, updates, savedResponses } = setup();
    fixture.componentRef.setInput('editable', true);
    const data: BatchStructure = { revision: 'r1', elements: [
      { id: 'root', type: 'volume', parent_id: null, allowedChildren: ['page'], canDelete: false },
      { id: 'page', type: 'page', parent_id: 'root', allowedChildren: [], canDelete: false },
      { id: 'page2', type: 'page', parent_id: 'root', allowedChildren: [], canDelete: false },
    ] };
    responses[0].next(data);
    fixture.detectChanges();
    const buttons = element.querySelectorAll<HTMLButtonElement>('.node-actions');
    buttons[2].click();
    fixture.detectChanges();
    await fixture.whenStable();
    const up = [...document.querySelectorAll<HTMLButtonElement>('button[mat-menu-item]')]
      .find(button => button.textContent?.includes('batchStructure.edit.up'))!;
    up.click();
    fixture.detectChanges();
    expect(updates).toHaveLength(0);
    expect(fixture.componentInstance.dirty()).toBe(true);
    expect([...element.querySelectorAll('[data-node-id]')].map(node => node.getAttribute('data-node-id'))).toEqual(['root','page2','page']);
    fixture.componentInstance.save();
    fixture.detectChanges();
    expect(updates).toHaveLength(1);
    expect(updates[0].revision).toBe('r1');
    expect(updates[0].elements.map(node => node.id)).toEqual(['root','page2','page']);
    expect(element.querySelector<HTMLButtonElement>('.node-actions')!.disabled).toBe(true);
    let saved = 0;
    fixture.componentInstance.saved.subscribe(() => saved++);
    savedResponses[0].next({ ...data, revision: 'r2', elements: [data.elements[0], data.elements[2], data.elements[1]] });
    savedResponses[0].complete();
    fixture.detectChanges();
    expect(saved).toBe(1);
    expect([...element.querySelectorAll('[data-node-id]')].map(node => node.getAttribute('data-node-id'))).toEqual(['root','page2','page']);
  });

  it('retains the local draft after a failed save and discards it only after successful refresh', async () => {
    const { fixture, element, responses, updates, savedResponses } = setup();
    fixture.componentRef.setInput('editable', true);
    const data: BatchStructure = { revision: 'r1', elements: [
      { id: 'root', type: 'volume', parent_id: null, allowedChildren: ['page'] },
      { id: 'page', type: 'page', parent_id: 'root', allowedChildren: [] },
      { id: 'page2', type: 'page', parent_id: 'root', allowedChildren: [] },
    ] };
    responses[0].next(data);
    fixture.detectChanges();
    element.querySelectorAll<HTMLButtonElement>('.node-actions')[2].click();
    fixture.detectChanges();
    await fixture.whenStable();
    [...document.querySelectorAll<HTMLButtonElement>('button[mat-menu-item]')]
      .find(button => button.textContent?.includes('batchStructure.edit.up'))!.click();
    fixture.detectChanges();
    expect(updates).toHaveLength(0);
    fixture.componentInstance.save();
    savedResponses[0].error(new Error('Save failed'));
    fixture.detectChanges();
    expect(fixture.componentInstance.dirty()).toBe(true);
    expect([...element.querySelectorAll('[data-node-id]')].map(node => node.getAttribute('data-node-id'))).toEqual(['root','page2','page']);
    fixture.componentInstance.refresh();
    fixture.detectChanges();
    responses[1].error(new Error('Refresh failed'));
    fixture.detectChanges();
    expect(fixture.componentInstance.dirty()).toBe(true);
    fixture.componentInstance.refresh();
    fixture.detectChanges();
    responses[2].next(data);
    fixture.detectChanges();
    expect(fixture.componentInstance.dirty()).toBe(false);
    expect([...element.querySelectorAll('[data-node-id]')].map(node => node.getAttribute('data-node-id'))).toEqual(['root','page','page2']);
  });

  it('handles native dragging into a parent locally and sends it only after Save', () => {
    const { fixture, element, responses, updates } = setup();
    fixture.componentRef.setInput('editable', true);
    responses[0].next({ revision: 'r1', elements: [
      { id: 'root', type: 'volume', parent_id: null, allowedChildren: ['supplement','page'] },
      { id: 'folder', type: 'supplement', parent_id: 'root', allowedChildren: ['page'] },
      { id: 'page', type: 'page', parent_id: 'root', allowedChildren: [] },
    ] });
    fixture.detectChanges();
    const source = element.querySelector<HTMLElement>('[data-node-id="page"] .object')!;
    expect(source.getAttribute('draggable')).toBe('true');
    source.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
    const target = element.querySelector<HTMLElement>('[data-node-id="folder"]')!;
    Object.defineProperty(target, 'getBoundingClientRect', { value: () => new DOMRect(0, 0, 200, 100) });
    const drag = () => {
      const event = new Event('dragover', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clientY', { value: 50 });
      return event;
    };
    const over = drag();
    target.dispatchEvent(over);
    fixture.detectChanges();
    expect(over.defaultPrevented).toBe(true);
    expect(target.classList.contains('drop-target')).toBe(true);
    const dropped = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(dropped, 'clientY', { value: 50 });
    target.dispatchEvent(dropped);
    fixture.detectChanges();
    expect(fixture.componentInstance.dirty()).toBe(true);
    expect(updates).toHaveLength(0);
    expect(element.querySelector<HTMLElement>('[data-node-id="page"]')!.style.paddingInlineStart).toBe('2.5rem');
    fixture.componentInstance.save();
    expect(updates[0].elements.find(node => node.id === 'page')?.parent_id).toBe('folder');
  });


  it('selects pages with Ctrl, Shift and Ctrl+Shift without changing the draft', () => {
    const { fixture, element, responses, updates } = setup();
    responses[0].next({ elements: [
      { id: 'root', type: 'volume', parent_id: null, allowedChildren: ['page'] },
      ...['page','p2','p3','p4','p5'].map(id => ({ id, type: 'page', parent_id: 'root', allowedChildren: [] })),
    ] });
    fixture.detectChanges();
    const click = (id: string, modifiers: MouseEventInit) => {
      element.querySelector<HTMLElement>('[data-node-id="' + id + '"] .object')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, ...modifiers }));
      fixture.detectChanges();
    };
    const selected = () => [...element.querySelectorAll('li')].filter(row => row.querySelector('[aria-pressed="true"]')).map(row => row.getAttribute('data-node-id'));
    click('p3', { ctrlKey: true });
    expect(selected()).toEqual(['page','p3']);
    click('p5', { shiftKey: true });
    expect(selected()).toEqual(['p3','p4','p5']);
    click('page', { ctrlKey: true, shiftKey: true });
    expect(selected()).toEqual(['page','p2','p3','p4','p5']);
    click('p2', { ctrlKey: true });
    expect(selected()).toEqual(['page','p3','p4','p5']);
    expect(fixture.componentInstance.dirty()).toBe(false);
    expect(updates).toHaveLength(0);
  });

  it('drags a nonadjacent selection as an ordered block and saves the complete group only on demand', () => {
    const { fixture, element, responses, updates } = setup();
    fixture.componentRef.setInput('editable', true);
    responses[0].next({ revision: 'r1', elements: [
      { id: 'root', type: 'volume', parent_id: null, allowedChildren: ['page'] },
      ...['page','p2','p3','p4','p5'].map(id => ({ id, type: 'page', parent_id: 'root', allowedChildren: [] })),
    ] });
    fixture.detectChanges();
    element.querySelector<HTMLElement>('[data-node-id="p3"] .object')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    fixture.detectChanges();
    element.querySelector<HTMLElement>('[data-node-id="p3"] .object')!
      .dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
    const target = element.querySelector<HTMLElement>('[data-node-id="p4"]')!;
    Object.defineProperty(target, 'getBoundingClientRect', { value: () => new DOMRect(0, 0, 200, 100) });
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'clientY', { value: 95 });
    target.dispatchEvent(drop);
    fixture.detectChanges();
    expect([...element.querySelectorAll('li')].map(row => row.getAttribute('data-node-id')))
      .toEqual(['root','p2','p4','page','p3','p5']);
    expect(fixture.componentInstance.dirty()).toBe(true);
    expect(updates).toHaveLength(0);
    fixture.componentInstance.save();
    expect(updates[0].revision).toBe('r1');
    expect(updates[0].elements.map(node => node.id)).toEqual(['root','p2','p4','page','p3','p5']);
  });

  it('can retry after an error and reloads when the revision changes', () => {
    const { fixture, element, responses } = setup();
    responses[0].error(new Error('offline'));
    fixture.detectChanges();
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
    element.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    fixture.detectChanges();
    expect(responses).toHaveLength(2);
    responses[1].next({ elements: [] });
    fixture.detectChanges();
    expect(element.textContent).toContain('batchStructure.empty');
    fixture.componentRef.setInput('revision', 1);
    fixture.detectChanges();
    expect(responses).toHaveLength(3);
    expect(element.querySelector('[role="status"]')).not.toBeNull();
  });
});
