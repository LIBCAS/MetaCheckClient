import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Component, TemplateRef, viewChild } from '@angular/core';
import { provideTranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { MetacheckApiService, ObjectInfo } from '../../services/metacheck-api.service';
import { ObjectPages } from './object-pages';

@Component({
  template: `<ng-template #thumbnails let-pages>
    @for (page of pages; track page.uuid) { <img [alt]="page.uuid" /> }
  </ng-template>`,
})
class ThumbnailTemplate {
  readonly template = viewChild.required<TemplateRef<{ $implicit: readonly ObjectInfo[] }>>('thumbnails');
}

describe('ObjectPages', () => {
  function setup() {
    const requests: { batchId: number; pid: string; response: Subject<ObjectInfo[]> }[] = [];
    TestBed.configureTestingModule({
      imports: [ObjectPages, ThumbnailTemplate],
      providers: [
        provideHttpClient(),
        provideTranslateService({ lang: 'en', fallbackLang: 'en' }),
        { provide: MetacheckApiService, useValue: {
          getObjectPages: (batchId: number, pid: string) => {
            const response = new Subject<ObjectInfo[]>();
            requests.push({ batchId, pid, response });
            return response;
          },
          getObjectImageUrl: () => '',
        } },
      ],
    });
    const templateFixture = TestBed.createComponent(ThumbnailTemplate);
    templateFixture.detectChanges();
    const fixture = TestBed.createComponent(ObjectPages);
    fixture.componentRef.setInput('thumbnails', templateFixture.componentInstance.template());
    fixture.componentRef.setInput('batchId', 42);
    fixture.componentRef.setInput('object', { uuid: 'chapter-1', model: 'chapter' });
    fixture.componentRef.setInput('label', 'Chapter one');
    fixture.detectChanges();
    return { fixture, requests, element: fixture.nativeElement as HTMLElement };
  }

  it('shows only the returned thumbnails without changing object selection', () => {
    const { fixture, requests, element } = setup();
    expect(requests[0].batchId).toBe(42);
    expect(requests[0].pid).toBe('chapter-1');
    expect(element.querySelector('mat-progress-bar')).not.toBeNull();
    requests[0].response.next([{ uuid: 'page-2', model: 'page', elementsInfoResponse: [{ field: 'pageNumber', value: 'II' }] }]);
    fixture.detectChanges();
    expect(element.querySelectorAll('img')).toHaveLength(1);
    expect(element.querySelector('img')?.alt).toBe('page-2');
    expect(element.querySelector('h3')?.textContent).toBe('Chapter one');
    expect(element.querySelectorAll('button')).toHaveLength(0);
  });

  it('cancels the previous request when the selected object changes', () => {
    const { fixture, requests, element } = setup();
    fixture.componentRef.setInput('object', { uuid: 'article-1', model: 'article' });
    fixture.detectChanges();
    expect(requests[0].response.observed).toBe(false);
    expect(requests[1].pid).toBe('article-1');
    requests[0].response.next([{ uuid: 'stale-page', model: 'page' }]);
    requests[1].response.next([]);
    fixture.detectChanges();
    expect(element.querySelectorAll('img')).toHaveLength(0);
    expect(element.textContent).toContain('batchDetail.objectPages.empty');
    fixture.destroy();
    expect(requests[1].response.observed).toBe(false);
  });

  it('reports a failed request and allows retrying', () => {
    const { fixture, requests, element } = setup();
    requests[0].response.error(new Error('Unavailable'));
    fixture.detectChanges();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('batchDetail.objectPages.error');
    element.querySelector<HTMLButtonElement>('button')!.click();
    fixture.detectChanges();
    expect(requests).toHaveLength(2);
    expect(element.querySelector('[role="alert"]')).toBeNull();
    requests[1].response.next([]);
    fixture.detectChanges();
    expect(element.textContent).toContain('batchDetail.objectPages.empty');
  });
});
