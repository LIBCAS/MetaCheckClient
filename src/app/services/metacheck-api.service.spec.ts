import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { METACHECK_API_BASE_URL, MetacheckApiService, apiErrorMessage } from './metacheck-api.service';
import { HttpErrorResponse } from '@angular/common/http';

describe('MetacheckApiService', () => {
  let service: MetacheckApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        MetacheckApiService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: METACHECK_API_BASE_URL, useValue: '/api/rest/v1' },
      ],
    });

    service = TestBed.inject(MetacheckApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('finishes a batch using the existing form endpoint', () => {
    service.finishBatch(42).subscribe();
    const request = http.expectOne('/api/rest/v1/object');
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Content-Type')).toContain('application/x-www-form-urlencoded');
    expect(request.request.body.get('batchId')).toBe('42');
    request.flush({ message: 'Batch was marked as done.' });
  });

  it('downloads the complete batch as a blob through the HTTP client', () => {
    const blob = new Blob(['{"elements":[],"custom":"preserved"}'], { type: 'application/json' });
    service.downloadBatch(42).subscribe(value => expect(value).toBe(blob));
    const request = http.expectOne('/api/rest/v1/batch/42/download');
    expect(request.request.method).toBe('GET');
    expect(request.request.responseType).toBe('blob');
    request.flush(blob);
  });

  it('updates hierarchy with JSON including revision and a new logical node', () => {
    const structure = { revision: 'r1', elements: [{ id: 'new', type: 'chapter', parent_id: 'root', title: 'Chapter' }] };
    service.updateBatchStructure(42, structure).subscribe();
    const request = http.expectOne('/api/rest/v1/batch/42/structure');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(structure);
    request.flush(structure);
  });

  it('loads the hierarchy of the requested batch', () => {
    const structure = { elements: [{ id: 'root', type: 'title', parent_id: null }] };
    service.getBatchStructure(42).subscribe(value => expect(value).toEqual(structure));
    const request = http.expectOne('/api/rest/v1/batch/42/structure');
    expect(request.request.method).toBe('GET');
    request.flush(structure);
  });

  it('loads only pages belonging to the requested object', () => {
    const pages = [{ uuid: 'page-1', model: 'page' }];
    service.getObjectPages(42, 'uuid:chapter-1').subscribe(value => expect(value).toEqual(pages));
    const request = http.expectOne(req => req.url === '/api/rest/v1/object/pages');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('batchId')).toBe('42');
    expect(request.request.params.get('pid')).toBe('uuid:chapter-1');
    request.flush(pages);
  });

  it('should request application info from the API base path', () => {
    service.getApplicationInfo().subscribe();

    const request = http.expectOne('/api/rest/v1/application');
    expect(request.request.method).toBe('GET');
    request.flush({});
  });

  it('should request client config from the API base path', () => {
    service.getClientConfig().subscribe();

    const request = http.expectOne('/api/rest/v1/application/clientConfig');
    expect(request.request.method).toBe('GET');
    request.flush({ standaloneApp: true });
  });

  it('should encode batch filters as query parameters', () => {
    service
      .listBatches({
        state: 'GENERATED',
        path: 'proarc_users/batch-1',
        startRow: 10,
        size: 25,
        sortBy: 'createDate',
        sort: 'desc',
      })
      .subscribe();

    const request = http.expectOne((req) => req.url === '/api/rest/v1/batch');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('state')).toBe('GENERATED');
    expect(request.request.params.get('folder')).toBe('proarc_users/batch-1');
    expect(request.request.params.get('_startRow')).toBe('10');
    expect(request.request.params.get('_size')).toBe('25');
    expect(request.request.params.get('_sortBy')).toBe('createDate');
    expect(request.request.params.get('_sort')).toBe('desc');
    request.flush({ status: 0, startRow: 10, endRow: 34, total: 0, data: [] });
  });

  it('should serialize new batch form parameters according to the API contract', () => {
    service
      .addNewBatch({
        path: 'proarc_users/batch-1',
        engine: 'Engine A',
        proarcBatchId: 42,
      })
      .subscribe();

    const request = http.expectOne('/api/rest/v1/batch');
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Content-Type')).toBe('application/x-www-form-urlencoded');
    expect(request.request.body.get('folder')).toBe('proarc_users/batch-1');
    expect(request.request.body.get('engine')).toBe('Engine A');
    expect(request.request.body.get('proarcBatchId')).toBe('42');
    request.flush({ batchId: 1, path: 'proarc_users/batch-1' });
  });

  it('should pass batch id as a path parameter when stopping and restarting a batch', () => {
    service.stopBatch(7).subscribe();
    service.restartBatch(7).subscribe();

    const stopRequest = http.expectOne('/api/rest/v1/batch/7/stop');
    expect(stopRequest.request.method).toBe('POST');
    expect(stopRequest.request.body).toBeNull();
    stopRequest.flush({ batchId: 7, state: 'STOPPED' });

    const restartRequest = http.expectOne('/api/rest/v1/batch/7/restart');
    expect(restartRequest.request.method).toBe('POST');
    expect(restartRequest.request.body).toBeNull();
    restartRequest.flush({ batchId: 7, state: 'PLANNED' });
  });

  it('should pass object image type as the typ query parameter', () => {
    service.getObjectImage(7, '6d848d9c-0879-4f84-86db-9f49ea07fb99', 'thumbnail').subscribe();

    const request = http.expectOne((req) => req.url === '/api/rest/v1/object/image');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('batchId')).toBe('7');
    expect(request.request.params.get('pid')).toBe('6d848d9c-0879-4f84-86db-9f49ea07fb99');
    expect(request.request.params.get('typ')).toBe('thumbnail');
    request.flush(new Blob());
  });

  it('should serialize metadata updates as form data', () => {
    service
      .updateObjectMetadata({
        batchId: 7,
        pid: '6d848d9c-0879-4f84-86db-9f49ea07fb99',
        metadata: {
          uuid: '6d848d9c-0879-4f84-86db-9f49ea07fb99',
          model: 'page',
          mods: '<mods xmlns="http://www.loc.gov/mods/v3"><titleInfo><title>Updated title</title></titleInfo></mods>',
        },
      })
      .subscribe();

    const request = http.expectOne('/api/rest/v1/object/metadata');
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Content-Type')).toBe('application/x-www-form-urlencoded');
    expect(request.request.body.get('batchId')).toBe('7');
    expect(request.request.body.get('pid')).toBe('6d848d9c-0879-4f84-86db-9f49ea07fb99');
    const metadata = JSON.parse(request.request.body.get('metadata'));
    expect(metadata.mods).toContain('<title>Updated title</title>');
    expect(metadata.elementsInfoResponse).toBeUndefined();
    request.flush({ uuid: '6d848d9c-0879-4f84-86db-9f49ea07fb99', model: 'page', mods: metadata.mods });
  });

  it('should serialize bulk metadata updates as one form request', () => {
    service
      .updateObjectMetadataBulk({
        batchId: 7,
        updates: [
          {
            pid: '11111111-1111-1111-1111-111111111111',
            metadata: {
              elementsInfoResponse: [
                { field: 'pageNumber', edited: true, editedValue: '10' },
              ],
            },
          },
          {
            pid: '22222222-2222-2222-2222-222222222222',
            metadata: {
              elementsInfoResponse: [
                { field: 'pageNumber', edited: true, editedValue: '11' },
              ],
            },
          },
        ],
      })
      .subscribe();

    const request = http.expectOne('/api/rest/v1/object/metadata/bulk');
    expect(request.request.method).toBe('POST');
    expect(request.request.body.get('batchId')).toBe('7');
    expect(JSON.parse(request.request.body.get('updates'))).toHaveLength(2);
    request.flush([]);
  });

  it('sends a shared field value using repeated pid parameters without XML', () => {
    service.updateObjectMetadataBulk({ batchId: 7, pids: ['first', 'second'], field: 'pageType', value: 'normalPage' }).subscribe();
    const request = http.expectOne('/api/rest/v1/object/metadata/bulk');
    expect(request.request.body.getAll('pid')).toEqual(['first', 'second']);
    expect(request.request.body.get('field')).toBe('pageType');
    expect(request.request.body.get('value')).toBe('normalPage');
    expect(request.request.body.has('updates')).toBe(false);
    expect(request.request.body.has('mods')).toBe(false);
    request.flush([]);
  });

  it('reads complete MODS including provenance from the new metadata response', () => {
    const mods = '<mods xmlns="http://www.loc.gov/mods/v3"><extension type="metakatProvenance"/></mods>';
    let received: string | null = null;
    service.getObjectMetadata(7, 'first').subscribe(response => received = response.mods);
    http.expectOne(request => request.url === '/api/rest/v1/object/metadata').flush({ uuid: 'first', model: 'page', mods });
    expect(received).toBe(mods);
  });

  it('extracts structured API errors', () => {
    expect(apiErrorMessage(new HttpErrorResponse({ status: 400, error: { code: 'BAD_REQUEST', message: 'Neplatný MODS' } })))
      .toBe('Neplatný MODS');
  });
});
