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

  it('switches between the imported periodical volume and issue forms', async () => {
    const fixture = TestBed.createComponent(NdkEditor);
    fixture.componentRef.setInput('model', 'volume');
    fixture.componentRef.setInput('hierarchy', 'periodical');
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=full] button')!.click();
    fixture.detectChanges();
    expect(element.querySelector('.ndk-profile strong')?.textContent).toBe('proarc.model.model:ndkperiodicalvolume');
    expect(element.querySelector('[data-definition="subject"]')).toBeNull();
    expect(element.querySelector('[data-definition="part"]')).toBeNull();
    fixture.componentRef.setInput('model', 'issue');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element.querySelector('.ndk-profile strong')?.textContent).toBe('proarc.model.model:ndkperiodicalissue');
    expect(element.querySelector('[data-definition="subject"]')).not.toBeNull();
    expect(element.querySelector('[data-definition="part"]')).not.toBeNull();
    const select = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatSelectHarness.with({ selector: '.ndk-profile mat-select' }));
    await select.open();
    await select.clickOptions({ text: 'AACR' });
    fixture.detectChanges();
    expect(element.querySelector('[data-definition="originInfo/eventType"]')).toBeNull();
  });

  it('shows an unsupported model without substituting a monograph form', async () => {
    const fixture = TestBed.createComponent(NdkEditor);
    fixture.componentRef.setInput('model', 'unknown');
    const edits: NdkEdit[] = [];
    fixture.componentInstance.changed.subscribe(edit => edits.push(edit));
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role=status]')?.textContent).toContain('batchDetail.ndk.unsupportedModel');
    expect(element.querySelector('app-ndk-field')).toBeNull();
    expect(edits.at(-1)?.valid).toBe(false);
  });

  it('loads the cataloguing standard of each selected object', async () => {
    const fixture = TestBed.createComponent(NdkEditor);
    fixture.componentRef.setInput('model', 'title');
    fixture.componentRef.setInput('hierarchy', 'periodical');
    fixture.componentRef.setInput('objectId', 'first');
    fixture.componentRef.setInput('mods', '<mods xmlns="http://www.loc.gov/mods/v3"><recordInfo><descriptionStandard>aacr</descriptionStandard></recordInfo></mods>');
    fixture.detectChanges();
    const select = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatSelectHarness.with({ selector: '.ndk-profile mat-select' }));
    expect(await select.getValueText()).toBe('AACR');
    fixture.componentRef.setInput('objectId', 'second');
    fixture.componentRef.setInput('mods', null);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(await select.getValueText()).toBe('RDA');
  });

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
