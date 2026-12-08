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

  function xmlFixture(editable = true) {
    const fixture = TestBed.createComponent(NdkEditor);
    fixture.componentRef.setInput('mods', PAGE);
    fixture.componentRef.setInput('model', 'page');
    fixture.componentRef.setInput('editable', editable);
    const edits: NdkEdit[] = [];
    fixture.componentInstance.changed.subscribe(edit => edits.push(edit));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=xml] button')!.click();
    fixture.detectChanges();
    const textarea = element.querySelector<HTMLTextAreaElement>('app-xml-editor textarea')!;
    const edit = (value: string) => {
      textarea.value = value;
      textarea.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, element, textarea, edits, edit };
  }

  it('switches to XML without changing metadata and synchronizes XML edits back to the form', () => {
    const { fixture, element, textarea, edits, edit } = xmlFixture();
    expect(edits.at(-1)).toMatchObject({ dirty: false, valid: true });
    const xml = textarea.value.replace('<number>1</number>', '<number>2</number>')
      .replace('</mods>', '<extension><custom xmlns="urn:test">Keep me</custom></extension></mods>');
    edit(xml);
    expect(edits.at(-1)).toMatchObject({ mods: xml, dirty: true, valid: true });
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=simple] button')!.click();
    fixture.detectChanges();
    const index = element.querySelector<HTMLInputElement>('[data-definition="page/pageIndex"] input')!;
    expect(index.value).toBe('2');
    index.value = '3';
    index.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=xml] button')!.click();
    fixture.detectChanges();
    const result = element.querySelector<HTMLTextAreaElement>('app-xml-editor textarea')!.value;
    expect(result).toContain('<number>3</number>');
    expect(result).toContain('Keep me');
    expect(edits.at(-1)).toMatchObject({ dirty: true, valid: true });
  });

  it('retains invalid XML, blocks returning to the form and recovers after correction', () => {
    const { fixture, element, edits, edit } = xmlFixture();
    for (const xml of ['', '<mods>', '<mods/>', '<!DOCTYPE mods><mods xmlns="http://www.loc.gov/mods/v3"/>']) {
      edit(xml);
      expect(edits.at(-1)).toMatchObject({ mods: xml, dirty: true, valid: false });
      expect(element.querySelector('[role=alert]')?.textContent).toContain('batchDetail.ndk.invalidXml');
      expect(element.querySelector<HTMLButtonElement>('mat-button-toggle[value=simple] button')!.disabled).toBe(true);
      expect(element.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe(xml);
    }
    edit(PAGE);
    expect(edits.at(-1)?.valid).toBe(true);
    expect(element.querySelector('[role=alert]')).toBeNull();
    fixture.componentRef.setInput('mods', PAGE.replace('<number>1</number>', '<number>4</number>'));
    fixture.componentRef.setInput('objectId', 'another');
    fixture.detectChanges();
    expect(element.querySelector<HTMLTextAreaElement>('textarea')!.value).toContain('<number>4</number>');
    expect(edits.at(-1)).toMatchObject({ dirty: false, valid: true });
  });

  it('validates page index values edited in XML even after returning to the form', () => {
    const { fixture, element, textarea, edits, edit } = xmlFixture();
    edit(textarea.value.replace('<number>1</number>', '<number>0</number>'));
    expect(edits.at(-1)?.valid).toBe(false);
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=simple] button')!.click();
    fixture.detectChanges();
    expect(edits.at(-1)?.valid).toBe(false);
    const index = element.querySelector<HTMLInputElement>('[data-definition="page/pageIndex"] input')!;
    index.value = '2';
    index.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(edits.at(-1)?.valid).toBe(true);
  });

  it('keeps XML read-only when metadata editing is not allowed', () => {
    const { textarea, edits, edit } = xmlFixture(false);
    expect(textarea.readOnly).toBe(true);
    edit(PAGE.replace('<number>1</number>', '<number>9</number>'));
    expect(edits.at(-1)).toMatchObject({ dirty: false, valid: true });
  });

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
    fixture.componentRef.setInput('objectId', 'aacr-issue');
    fixture.componentRef.setInput('mods', '<mods xmlns="http://www.loc.gov/mods/v3"><recordInfo><descriptionStandard>aacr</descriptionStandard></recordInfo></mods>');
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
    fixture.componentRef.setInput('model', 'volume');
    fixture.componentRef.setInput('hierarchy', 'monograph');
    fixture.componentRef.setInput('objectId', 'first');
    fixture.componentRef.setInput('mods', '<mods xmlns="http://www.loc.gov/mods/v3"><recordInfo><descriptionStandard>aacr</descriptionStandard></recordInfo></mods>');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('mat-button-toggle[value=full] button')!.click();
    fixture.detectChanges();
    expect(element.querySelector('.ndk-profile mat-select')).toBeNull();
    expect(element.querySelector('[data-definition="originInfo/eventType"]')).toBeNull();
    fixture.componentRef.setInput('objectId', 'second');
    fixture.componentRef.setInput('mods', null);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element.querySelector('[data-definition="originInfo/eventType"]')).not.toBeNull();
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
