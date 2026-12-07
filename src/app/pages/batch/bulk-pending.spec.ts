import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { BulkPageEdit } from './bulk-page-edit';
import { MetadataResponse, MetacheckApiService } from '../../services/metacheck-api.service';

describe('bulk form pending state', () => {
  function setup() {
    const response = new Subject<MetadataResponse[]>();
    let writes = 0;
    TestBed.configureTestingModule({
      imports: [BulkPageEdit], providers: [
        provideTranslateService({ lang: 'en', fallbackLang: 'en' }),
        { provide: MetacheckApiService, useValue: { updateObjectMetadataBulk: () => { writes++; return response; } } },
      ],
    });
    const fixture = TestBed.createComponent(BulkPageEdit);
    fixture.componentRef.setInput('batchId', 1);
    fixture.componentRef.setInput('pages', [{ uuid: 'p1', model: 'page' }, { uuid: 'p2', model: 'page' }]);
    fixture.componentRef.setInput('pageTypeOptions', ['normalPage']);
    fixture.componentRef.setInput('sideOptions', ['left','right']);
    const dirty: boolean[] = [];
    const saving: boolean[] = [];
    let refreshed = 0;
    fixture.componentInstance.dirtyChanged.subscribe(value => dirty.push(value));
    fixture.componentInstance.savingChanged.subscribe(value => saving.push(value));
    fixture.componentInstance.refreshRequested.subscribe(() => refreshed++);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const input = host.querySelector<HTMLInputElement>('input[formControlName="pageIndex"]')!;
    input.value = '7';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    return { fixture, host, input, response, dirty, saving, writes: () => writes, refreshed: () => refreshed };
  }
  it('emits dirty immediately, saves only on demand and clears the draft after success', async () => {
    const state = setup();
    expect(state.dirty.at(-1)).toBe(true);
    expect(state.writes()).toBe(0);
    state.fixture.componentInstance.save();
    state.fixture.detectChanges();
    expect(state.writes()).toBe(1);
    expect(state.saving.at(-1)).toBe(true);
    expect(state.input.disabled).toBe(true);
    state.response.next([]);
    state.response.complete();
    await state.fixture.whenStable();
    state.fixture.detectChanges();
    expect(state.dirty.at(-1)).toBe(false);
    expect(state.saving.at(-1)).toBe(false);
    expect(state.input.value).toBe('');
  });
  it('retains failed edits and requests fresh server values when discarded', () => {
    const state = setup();
    state.fixture.componentInstance.save();
    state.response.error(new Error('Failed'));
    state.fixture.detectChanges();
    expect(state.dirty.at(-1)).toBe(true);
    expect(state.input.value).toBe('7');
    state.fixture.componentInstance.reload();
    state.fixture.detectChanges();
    expect(state.dirty.at(-1)).toBe(false);
    expect(state.refreshed()).toBe(1);
    expect(state.input.value).toBe('');
  });
});
