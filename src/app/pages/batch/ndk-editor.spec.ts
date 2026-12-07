import { TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatSelectHarness } from '@angular/material/select/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { NdkEditor, NdkEdit } from './ndk-editor';

const PAGE = `<mods xmlns="http://www.loc.gov/mods/v3">
  <part type="normalPage"><detail type="pageIndex"><number>1</number></detail></part>
  <genre>page</genre>
</mods>`;

describe('NDK editor saving', () => {
  beforeEach(() => TestBed.configureTestingModule({
    imports: [NdkEditor], providers: [provideTranslateService({ lang: 'en', fallbackLang: 'en' })],
  }));

  it('allows a combobox correction on a page that already has no printed page number', async () => {
    const fixture = TestBed.createComponent(NdkEditor);
    fixture.componentRef.setInput('mods', PAGE);
    fixture.componentRef.setInput('model', 'page');
    fixture.componentRef.setInput('editable', true);
    const edits: NdkEdit[] = [];
    fixture.componentInstance.changed.subscribe(edit => edits.push(edit));
    fixture.detectChanges();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const select = await loader.getHarness(MatSelectHarness.with({ selector: '[data-definition="page/pageType"] mat-select' }));
    await select.open();
    const options = await select.getOptions();
    await options[1].click();
    await fixture.whenStable();
    expect(edits.at(-1)).toMatchObject({ dirty: true, valid: true });
    expect(edits.at(-1)?.mods).not.toContain('type="normalPage"');
    expect(edits.at(-1)?.mods).not.toContain('type="pageNumber"');

    const index = fixture.nativeElement.querySelector('[data-definition="page/pageIndex"] input') as HTMLInputElement;
    index.value = '0';
    index.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(edits.at(-1)).toMatchObject({ dirty: true, valid: false });
    index.value = '2';
    index.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(edits.at(-1)).toMatchObject({ dirty: true, valid: true });
  });
});
