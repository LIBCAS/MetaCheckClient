import { NdkBinding, NdkDocument } from './ndk-document';
import { NDK_DEFINITIONS } from './ndk-definitions.generated';
import { NdkDefinition } from './ndk-definition';

const XML = `<mods xmlns="http://www.loc.gov/mods/v3" xmlns:p="https://github.com/DCGM/MetaKat/ns/provenance/1.0">
  <titleInfo ID="TITLE"><title>První název</title></titleInfo>
  <titleInfo ID="ALT" type="alternative"><title>Druhý název</title></titleInfo>
  <extension type="metakatProvenance"><p:provenance version="1.0"><p:assertion target="#TITLE" property="title" index="1" selectedEvent="E1">
    <p:event id="E1" action="extract"><p:observedValue>První název</p:observedValue><p:confidence>0.8</p:confidence></p:event>
  </p:assertion></p:provenance></extension>
  <extension type="other"><custom xmlns="urn:test">Keep</custom></extension>
</mods>`;
function definition(id: string, definitions: readonly NdkDefinition[] = NDK_DEFINITIONS.rda): NdkDefinition {
  for (const item of definitions) {
    if (item.id === id) return item;
    if (item.children) {
      try { return definition(id, item.children); } catch { /* Continue with siblings. */ }
    }
  }
  throw new Error(id);
}
function child(session: NdkDocument, parent: NdkBinding, id: string): NdkBinding {
  return session.instances(definition(id), parent.id)[0];
}

describe('ProArc NDK MODS bindings', () => {
  it('shows supplied elements and attributes, but adds missing M fields only for elements', () => {
    const session = new NdkDocument('<mods xmlns="http://www.loc.gov/mods/v3"><originInfo><agent><namePart/></agent><dateCreated/></originInfo><titleInfo type=""/></mods>');
    const publication = session.instances(definition('originInfo'))[0];
    expect(session.visibleInSimpleForm(publication)).toBe(true);
    expect(session.visibleInSimpleForm(child(session, publication, 'originInfo/agent'))).toBe(true);
    expect(session.visibleInSimpleForm(child(session, publication, 'originInfo/dateCreated'))).toBe(true);
    expect(session.visibleInSimpleForm(child(session, publication, 'originInfo/issuance'))).toBe(true);
    expect(session.visibleInSimpleForm(child(session, publication, 'originInfo/eventType'))).toBe(false);
    expect(session.visibleInSimpleForm(child(session, publication, 'originInfo/copyrightDate'))).toBe(false);
    const title = session.instances(definition('titleInfo'))[0];
    expect(session.visibleInSimpleForm(child(session, title, 'titleInfo/type'))).toBe(true);
  });

  it('does not expose missing attributes from defaults or M usage, and retains edited attributes', () => {
    const session = new NdkDocument('<mods xmlns="http://www.loc.gov/mods/v3"><originInfo><place><placeTerm>Praha</placeTerm></place></originInfo></mods>');
    const publication = session.instances(definition('originInfo'))[0];
    const place = child(session, publication, 'originInfo/place');
    const term = child(session, place, 'originInfo/place/placeTerm');
    const type = child(session, term, 'originInfo/place/placeTerm/type');
    expect(session.value(type)).toBe('text');
    expect(session.visibleInSimpleForm(type)).toBe(false);
    const edited = session.apply({ kind: 'value', id: type.id, value: 'code' });
    expect(edited.visibleInSimpleForm(type)).toBe(true);
    const reset = edited.apply({ kind: 'reset', id: type.id });
    expect(reset.visibleInSimpleForm(type)).toBe(false);
  });

  it('uses the entire imported monograph profiles, not the earlier flat field list', () => {
    expect(NDK_DEFINITIONS.rda.map(item => item.id)).toEqual([
      'titleInfo','name','originInfo','location','subject','language','abstract','physicalDescription','tableOfContents','note',
      'genre','identifier','classification','typeOfResource','part','recordInfo','relatedItem',
    ]);
    expect(definition('relatedItem/subject/topic/valueURI').kind).toBe('attribute');
    expect(definition('name/namePart/type').options?.some(option => option.value === 'family')).toBe(true);
    expect(definition('originInfo/eventType').required).toBe(true);
    expect(() => definition('originInfo/eventType', NDK_DEFINITIONS.aacr)).toThrow();
  });

  it('preserves untouched XML and provenance and edits only the chosen repeated occurrence', () => {
    const session = new NdkDocument(XML);
    expect(session.dirty).toBe(false);
    const titles = session.instances(definition('titleInfo'));
    const secondTitle = child(session, titles[1], 'titleInfo/title');
    const updated = session.apply({ kind: 'value', id: secondTitle.id, value: 'Změněná alternativa' });
    const doc = new DOMParser().parseFromString(updated.serialize(), 'application/xml');
    expect(Array.from(doc.getElementsByTagNameNS('http://www.loc.gov/mods/v3', 'title')).map(node => node.textContent))
      .toEqual(['První název','Změněná alternativa']);
    expect(doc.getElementsByTagNameNS('urn:test', 'custom')[0].textContent).toBe('Keep');
    expect(doc.getElementsByTagNameNS('https://github.com/DCGM/MetaKat/ns/provenance/1.0','event')).toHaveLength(1);
    expect(session.dirty).toBe(false);
  });

  it('creates nested optional groups and retains binding identity while typing', () => {
    let session = new NdkDocument(null);
    const group = session.instances(definition('titleInfo'))[0];
    let title = child(session, group, 'titleInfo/title');
    const id = title.id;
    session = session.apply({ kind: 'value', id, value: 'N' });
    title = child(session, session.instances(definition('titleInfo'))[0], 'titleInfo/title');
    expect(title.id).toBe(id);
    session = session.apply({ kind: 'value', id, value: 'Nový název' });
    expect(session.serialize()).toContain('Nový název');
    expect(session.serialize()).not.toContain('<mods:value');
  });

  it('keeps related-item and subject fields inside their own parent occurrence', () => {
    let session = new NdkDocument(XML);
    const related = session.instances(definition('relatedItem'))[0];
    const name = child(session, related, 'relatedItem/name');
    const namePart = child(session, name, 'relatedItem/name/namePart');
    const value = child(session, namePart, 'relatedItem/name/namePart/value');
    session = session.apply({ kind: 'value', id: value.id, value: 'Autor souvisejícího díla' });
    const doc = new DOMParser().parseFromString(session.serialize(), 'application/xml');
    const root = doc.documentElement;
    expect(Array.from(root.children).some(node => node.localName === 'name')).toBe(false);
    expect(doc.getElementsByTagNameNS('http://www.loc.gov/mods/v3','relatedItem')[0].textContent).toContain('Autor souvisejícího díla');
  });

  it('supports repeated identifiers, removal and undo without losing other identifiers', () => {
    let session = new NdkDocument('<mods xmlns="http://www.loc.gov/mods/v3"><identifier type="isbn">one</identifier><identifier type="isbn">two</identifier></mods>');
    const identifiers = session.instances(definition('identifier'));
    session = session.apply({ kind: 'remove', id: identifiers[0].id });
    expect(session.serialize()).not.toContain('>one<');
    expect(session.serialize()).toContain('>two<');
    session = session.apply({ kind: 'restore', id: identifiers[0].id });
    expect(session.serialize()).toContain('>one<');
    expect(session.dirty).toBe(false);
  });

  it('maps all NDK page fields including physical description and identifiers', () => {
    let session = new NdkDocument('<mods xmlns="http://www.loc.gov/mods/v3"><part type="normalPage"><detail type="pageIndex"><number>1</number></detail><detail type="page number"><number>iv</number></detail></part><genre>page</genre></mods>');
    const page = session.instances(NDK_DEFINITIONS.page[0])[0];
    const fields = NDK_DEFINITIONS.page[0].children!;
    const type = session.instances(fields[0], page.id)[0];
    expect(session.value(type)).toBe('normalPage');
    const number = session.instances(fields[2], page.id)[0];
    expect(session.value(number)).toBe('iv');
    const note = session.instances(fields[5], page.id)[0];
    session = session.apply({ kind: 'value', id: note.id, value: 'Popis obsahu strany' });
    const doc = new DOMParser().parseFromString(session.serialize(),'application/xml');
    expect(doc.getElementsByTagNameNS('http://www.loc.gov/mods/v3','physicalDescription')[0].textContent).toBe('Popis obsahu strany');
    expect(doc.getElementsByTagNameNS('http://www.loc.gov/mods/v3','detail')).toHaveLength(2);
  });

  it('preserves selected-event confidence and never fabricates a score for annotations', () => {
    const session = new NdkDocument(XML);
    const title = child(session, session.instances(definition('titleInfo'))[0], 'titleInfo/title');
    expect(session.provenance(title)).toEqual({ action: 'extract', confidence: 0.8, eventId: 'E1' });
    const manual = new NdkDocument(XML.replace('action="extract"','action="annotate"'));
    const manualTitle = child(manual, manual.instances(definition('titleInfo'))[0], 'titleInfo/title');
    expect(manual.provenance(manualTitle)).toEqual({ action: 'annotate', confidence: null, eventId: 'E1' });
  });

  it('reads historical values only for the addressed field and keeps them after a local edit', () => {
    const xml = XML.replace('<p:event id="E1"', '<p:event id="E0" action="import"><p:observedValue>Původní název</p:observedValue></p:event><p:event id="E1"');
    const session = new NdkDocument(xml);
    const groups = session.instances(definition('titleInfo'));
    const title = child(session, groups[0], 'titleInfo/title');
    expect(session.provenanceValues(title)).toEqual([
      { action: 'import', value: 'Původní název' },
      { action: 'extract', value: 'První název' },
    ]);
    expect(session.provenanceValues(child(session, groups[1], 'titleInfo/title'))).toEqual([]);
    const edited = session.apply({ kind: 'value', id: title.id, value: 'Ruční oprava' });
    expect(edited.originalValue(title)).toBe('První název');
    expect(edited.provenanceValues(title)).toEqual(session.provenanceValues(title));
    expect(edited.serialize()).toContain('Původní název');
  });

  it('allows incomplete drafts and clearing required values while retaining full validation', () => {
    const session = new NdkDocument(XML);
    const title = child(session, session.instances(definition('titleInfo'))[0], 'titleInfo/title');
    const cleared = session.apply({ kind: 'value', id: title.id, value: '' });
    expect(cleared.valid(NDK_DEFINITIONS.rda, 'root', 'changes')).toBe(true);
    expect(cleared.valid(NDK_DEFINITIONS.rda)).toBe(false);

    const empty = new NdkDocument(null);
    const publication = empty.instances(definition('originInfo'))[0];
    const agent = child(empty, publication, 'originInfo/agent');
    const name = child(empty, agent, 'originInfo/agent/namePart');
    const publisher = child(empty, name, 'originInfo/agent/namePart/value');
    const created = empty.apply({ kind: 'value', id: publisher.id, value: 'New publisher' });
    // Missing eventType/issuance does not block saving a publisher draft.
    expect(created.valid(NDK_DEFINITIONS.rda, 'root', 'changes')).toBe(true);
    expect(created.valid(NDK_DEFINITIONS.rda)).toBe(false);
    const xml = new DOMParser().parseFromString(created.serialize(), 'application/xml');
    expect(xml.getElementsByTagNameNS('http://www.loc.gov/mods/v3', 'agent')[0].textContent).toBe('New publisher');
  });
});
