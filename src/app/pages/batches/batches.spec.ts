import { TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, convertToParamMap } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { Batches } from './batches';
import { Batch, MetacheckApiService } from '../../services/metacheck-api.service';

describe('Batch retry', () => {
  it('offers retry for failed/stopped batches, prevents duplicate submission and refreshes the list', () => {
    const pending = new Subject<Batch>();
    const requested: number[] = [];
    let lists = 0;
    TestBed.configureTestingModule({
      imports: [Batches],
      providers: [
        provideRouter([]), provideTranslateService({ lang: 'en', fallbackLang: 'en' }),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
        { provide: MetacheckApiService, useValue: {
          listBatches: () => { lists++; return of({ data: [
            { batchId: 1, state: 'FAILED', processingStep: 'DOWNLOADING', path: 'failed' },
            { batchId: 2, state: 'STOPPED', path: 'stopped' },
            { batchId: 3, state: 'GENERATED', path: 'completed' },
          ], total: 3 }); },
          restartBatch: (id: number) => { requested.push(id); return pending; },
        } },
      ],
    });
    const fixture = TestBed.createComponent(Batches);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const buttons = element.querySelectorAll<HTMLButtonElement>('button[aria-label="batchRetry.action"]');
    expect(buttons).toHaveLength(2);
    let bubbled = 0;
    buttons[0].closest('tr')!.addEventListener('click', () => bubbled++);
    buttons[0].click();
    fixture.componentInstance.restartBatch(1);
    fixture.detectChanges();
    expect(requested).toEqual([1]);
    expect(bubbled).toBe(0);
    expect(buttons[0].disabled).toBe(true);
    pending.next({ batchId: 1, state: 'PLANNED', processingStep: 'DOWNLOADING' });
    pending.complete();
    fixture.detectChanges();
    expect(lists).toBe(2);
    expect(element.querySelector<HTMLButtonElement>('button[aria-label="batchRetry.action"]')!.disabled).toBe(false);
  });
});
