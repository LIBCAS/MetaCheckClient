import { HttpClient } from '@angular/common/http';
import { Directive, ElementRef, effect, inject, input } from '@angular/core';

/** Load protected thumbnails through HttpClient so bearer headers never enter URLs. */
@Directive({ selector: 'img[appProtectedImage]' })
export class ProtectedImage {
  readonly appProtectedImage = input.required<string>();
  private readonly image = inject<ElementRef<HTMLImageElement>>(ElementRef);
  private readonly http = inject(HttpClient);

  constructor() {
    effect(onCleanup => {
      const source = this.appProtectedImage();
      this.image.nativeElement.removeAttribute('src');
      if (!source) return;
      let blobUrl: string | undefined;
      const subscription = this.http.get(source, { responseType: 'blob' }).subscribe({
        next: blob => {
          blobUrl = URL.createObjectURL(blob);
          this.image.nativeElement.src = blobUrl;
        },
        error: () => this.image.nativeElement.removeAttribute('src'),
      });
      onCleanup(() => {
        subscription.unsubscribe();
        if (blobUrl) URL.revokeObjectURL(blobUrl);
      });
    });
  }
}
