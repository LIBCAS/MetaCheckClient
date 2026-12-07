import { MODS_FIELD_GROUPS, addModsField, readModsMetadata, writeModsMetadata } from './mods-metadata';

const NS = 'http://www.loc.gov/mods/v3';
const PROVENANCE = 'https://github.com/DCGM/MetaKat/ns/provenance/1.0';
const xml = `<m:mods xmlns:m="${NS}" xmlns:p="${PROVENANCE}">
  <m:titleInfo ID="TITLE"><m:title xml:lang="cs">Původní &amp; název</m:title></m:titleInfo>
  <m:part ID="PART"><m:detail type="pageIndex"><m:number>1</m:number></m:detail></m:part>
  <m:genre ID="GENRE" type="frontCover">page</m:genre>
  <m:extension type="metakatProvenance"><p:provenance version="1.0">
    <p:assertion target="#TITLE" property="title" index="1" selectedEvent="new">
      <p:event id="manual" action="annotate"><p:confidence>0.01</p:confidence></p:event>
      <p:event id="new" action="extract"><p:confidence>0.8</p:confidence></p:event>
    </p:assertion>
    <p:assertion target="#GENRE" property="type" index="1" selectedEvent="classification">
      <p:event id="classification" action="classify"><p:confidence>0.9</p:confidence></p:event>
    </p:assertion>
  </p:provenance></m:extension>
  <m:extension type="other"><extra xmlns="urn:extra">Preserve me</extra></m:extension>
</m:mods>`;

describe('MODS metadata editor', () => {
  it('creates every offered field in its correct MODS location', () => {
    let rows = readModsMetadata(null, 'page');
    for (const group of MODS_FIELD_GROUPS) {
      for (const field of group.fields) {
        rows = addModsField(rows, field);
        const row = rows.filter(item => item.field === field).at(-1);
        if (row) { row.edited = true; row.editedValue = field === 'pageIndex' ? '1' : `value-${field}`; }
      }
    }
    const result = writeModsMetadata(null, rows);
    const roundtrip = readModsMetadata(result, 'page');
    for (const group of MODS_FIELD_GROUPS) {
      for (const field of group.fields) {
        expect(roundtrip.some(row => row.field === field
          && row.originalValue === (field === 'pageIndex' ? '1' : `value-${field}`)), field).toBe(true);
      }
    }
    const doc = new DOMParser().parseFromString(result, 'application/xml');
    expect(doc.getElementsByTagNameNS(NS, 'name')).toHaveLength(5);
    expect(Array.from(doc.getElementsByTagNameNS(NS, 'roleTerm')).map(node => node.textContent))
      .toEqual(['aut', 'edt', 'trl', 'ill', 'red']);
    expect(Array.from(doc.getElementsByTagNameNS(NS, 'originInfo')).some(node => node.getAttribute('eventType') === 'manufacture')).toBe(true);
  });

  it('adds repeated fields without overwriting existing values or provenance', () => {
    let rows = readModsMetadata(xml, 'page');
    rows = addModsField(rows, 'title');
    rows[rows.length - 1] = { ...rows[rows.length - 1], edited: true, editedValue: 'Druhý název' };
    rows = addModsField(rows, 'author');
    rows[rows.length - 1] = { ...rows[rows.length - 1], edited: true, editedValue: 'První autor' };
    rows = addModsField(rows, 'author');
    rows[rows.length - 1] = { ...rows[rows.length - 1], edited: true, editedValue: 'Druhý autor' };
    const result = writeModsMetadata(xml, rows);
    const roundtrip = readModsMetadata(result, 'page');
    expect(roundtrip.filter(row => row.field === 'title').map(row => row.originalValue)).toEqual(['Původní & název', 'Druhý název']);
    expect(roundtrip.filter(row => row.field === 'author').map(row => row.originalValue)).toEqual(['První autor', 'Druhý autor']);
    expect(new DOMParser().parseFromString(result, 'application/xml').getElementsByTagNameNS(PROVENANCE, 'event')).toHaveLength(3);
  });

  it('repeats genres and removes empty publication wrappers', () => {
    const original = `<mods xmlns="${NS}"><genre>first</genre><originInfo><place><placeTerm>Praha</placeTerm></place></originInfo></mods>`;
    let rows = addModsField(readModsMetadata(original, 'volume'), 'genre');
    rows[rows.length - 1] = { ...rows[rows.length - 1], edited: true, editedValue: 'second' };
    rows = rows.map(row => row.field === 'placeTerm' ? { ...row, edited: true, editedValue: null, removed: true } : row);
    const doc = new DOMParser().parseFromString(writeModsMetadata(original, rows), 'application/xml');
    expect(Array.from(doc.getElementsByTagNameNS(NS, 'genre')).map(node => node.textContent)).toEqual(['first', 'second']);
    expect(doc.getElementsByTagNameNS(NS, 'originInfo')).toHaveLength(0);
  });
  it('reads namespaced MODS and selected events rather than arbitrary annotations', () => {
    const rows = readModsMetadata(xml, 'page');
    expect(rows.find(row => row.field === 'title')).toMatchObject({ originalValue: 'Původní & název', action: 'extract', percentage: '0.8' });
    expect(rows.find(row => row.field === 'pageType')).toMatchObject({ originalValue: 'frontCover', action: 'classify', percentage: '0.9' });
    expect(rows.find(row => row.field === 'pageIndex')).toMatchObject({ originalValue: '1', action: 'unknown', percentage: null });
    expect(rows.some(row => row.label === 'confidence' || row.originalValue === 'Preserve me')).toBe(false);
  });

  it('changes one value while preserving IDs, language, other metadata and all extensions', () => {
    const rows = readModsMetadata(xml, 'page').map(row => row.field === 'title'
      ? { ...row, edited: true, editedValue: 'Nový <název> & text' } : row);
    const result = writeModsMetadata(xml, rows);
    const document = new DOMParser().parseFromString(result, 'application/xml');
    const title = document.getElementsByTagNameNS(NS, 'title')[0];
    expect(title.textContent).toBe('Nový <název> & text');
    expect(title.getAttribute('xml:lang')).toBe('cs');
    expect(document.getElementsByTagNameNS(NS, 'titleInfo')[0].getAttribute('ID')).toBe('TITLE');
    expect(document.getElementsByTagNameNS(NS, 'number')[0].textContent).toBe('1');
    expect(document.getElementsByTagNameNS(PROVENANCE, 'event')).toHaveLength(3);
    expect(document.getElementsByTagNameNS('urn:extra', 'extra')[0].textContent).toBe('Preserve me');
  });

  it('creates missing page fields from a response without MODS', () => {
    const rows = readModsMetadata(null, 'page').map(row => row.field === 'pageIndex'
      ? { ...row, edited: true, editedValue: '12' } : row);
    const result = writeModsMetadata(null, rows);
    expect(readModsMetadata(result, 'page').find(row => row.field === 'pageIndex')?.originalValue).toBe('12');
  });

  it('deletes a field without shifting later edit targets', () => {
    const source = `<mods xmlns="${NS}"><note>left</note><genre type="normalPage">page</genre></mods>`;
    const rows = readModsMetadata(source, 'page').map(row => row.field === 'side'
      ? { ...row, edited: true, editedValue: null } : row.field === 'genre'
        ? { ...row, edited: true, editedValue: 'reprePage' } : row);
    const result = writeModsMetadata(source, rows);
    const document = new DOMParser().parseFromString(result, 'application/xml');
    expect(document.getElementsByTagNameNS(NS, 'note')).toHaveLength(0);
    expect(document.getElementsByTagNameNS(NS, 'genre')[0].textContent).toBe('reprePage');
    expect(document.getElementsByTagNameNS(NS, 'genre')[0].getAttribute('type')).toBe('normalPage');
  });

  it('removes empty detail containers when deleting their number', () => {
    const rows = readModsMetadata(xml, 'page').map(row => row.field === 'pageIndex'
      ? { ...row, edited: true, editedValue: null } : row);
    const document = new DOMParser().parseFromString(writeModsMetadata(xml, rows), 'application/xml');
    expect(document.getElementsByTagNameNS(NS, 'detail')).toHaveLength(0);
  });

  it('does not convert unknown or imported origins to numeric confidence', () => {
    const manual = xml.replace('id="new" action="extract"', 'id="new" action="annotate"');
    expect(readModsMetadata(manual, 'page').find(row => row.field === 'title')).toMatchObject({ action: 'annotate', percentage: null });
    const imported = xml.replace('id="new" action="extract"', 'id="new" action="import"');
    expect(readModsMetadata(imported, 'page').find(row => row.field === 'title')).toMatchObject({ action: 'import', percentage: null });
    const missing = xml.replace('selectedEvent="new"', 'selectedEvent="missing"');
    expect(readModsMetadata(missing, 'page').find(row => row.field === 'title')).toMatchObject({ action: 'unknown', percentage: null });
  });

  it('uses legacy action priority only when selection is absent', () => {
    const legacy = xml.replace(' selectedEvent="new"', '');
    expect(readModsMetadata(legacy, 'page').find(row => row.field === 'title')).toMatchObject({ action: 'annotate', percentage: null });
  });

  it('protects UUIDs and rejects malformed XML and DTDs', () => {
    const source = `<mods xmlns="${NS}"><identifier type="uuid">original-id</identifier></mods>`;
    const rows = readModsMetadata(source, 'page').map(row => ({ ...row, edited: true, editedValue: 'changed' }));
    expect(rows.find(row => row.field === 'uuid')?.readOnly).toBe(true);
    expect(writeModsMetadata(source, rows)).toContain('original-id');
    expect(() => readModsMetadata('<mods>', 'page')).toThrow();
    expect(() => readModsMetadata('<!DOCTYPE mods><mods/>', 'page')).toThrow();
  });
});
