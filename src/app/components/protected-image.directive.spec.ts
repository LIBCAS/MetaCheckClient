import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ProtectedImage } from './protected-image.directive';

@Component({imports: [ProtectedImage], template: '<img [appProtectedImage]="url()" alt="Thumbnail">',
  changeDetection: ChangeDetectionStrategy.OnPush})
class ImageHost { readonly url = signal('/api/rest/v1/object/image?pid=1'); }

describe('ProtectedImage', () => {
  it('loads blobs with HttpClient and releases old URLs on replacement and destroy', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const create = vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second');
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, {createObjectURL: create, revokeObjectURL: revoke}));
    const fixture = TestBed.createComponent(ImageHost);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/rest/v1/object/image?pid=1').flush(new Blob(['image']));
    expect((fixture.nativeElement as HTMLElement).querySelector('img')?.getAttribute('src')).toBe('blob:first');
    fixture.componentInstance.url.set('/api/rest/v1/object/image?pid=2');
    fixture.detectChanges();
    expect(revoke).toHaveBeenCalledWith('blob:first');
    http.expectOne('/api/rest/v1/object/image?pid=2').flush(new Blob(['other']));
    fixture.destroy();
    expect(revoke).toHaveBeenCalledWith('blob:second');
    http.verify();
    vi.unstubAllGlobals();
  });
});
