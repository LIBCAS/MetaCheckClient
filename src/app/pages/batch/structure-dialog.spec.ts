import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideTranslateService } from '@ngx-translate/core';
import { StructureDialog, StructureDialogResult } from './structure-dialog';

describe('new logical object dialog', () => {
  it('requires a title and submits a trimmed name and the offered model', () => {
    const results: StructureDialogResult[] = [];
    TestBed.configureTestingModule({
      imports: [StructureDialog], providers: [
        provideTranslateService({ lang: 'en', fallbackLang: 'en' }),
        { provide: MAT_DIALOG_DATA, useValue: { mode: 'add', node: { id: 'root', type: 'volume', parent_id: null }, types: ['chapter'], parents: [] } },
        { provide: MatDialogRef, useValue: { close: (result: StructureDialogResult) => results.push(result) } },
      ],
    });
    const fixture = TestBed.createComponent(StructureDialog);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const submit = element.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(submit.disabled).toBe(true);
    const title = element.querySelector<HTMLInputElement>('input')!;
    title.value = '   ';
    title.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(submit.disabled).toBe(true);
    title.value = '  New chapter  ';
    title.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(submit.disabled).toBe(false);
    submit.click();
    expect(results).toEqual([{ type: 'chapter', title: 'New chapter', parentId: 'root' }]);
  });
});
