import { ndkObjectContext, resolveNdkModel } from './ndk-profile';
import { StructureElement } from '../../services/metacheck-api.service';

describe('ProArc form selection', () => {
  it.each([
    ['title', 'periodical', 'ndkperiodical'],
    ['volume', 'periodical', 'ndkperiodicalvolume'],
    ['issue', 'periodical', 'ndkperiodicalissue'],
    ['supplement', 'periodical', 'ndkperiodicalsupplement'],
    ['article', 'periodical', 'ndkarticle'],
    ['title', 'multipart', 'ndkmonographtitle'],
    ['volume', 'multipart', 'ndkmonographunit'],
    ['supplement', 'multipart', 'ndkmonographsupplement'],
    ['title', 'monograph', 'ndkmonographvolume'],
    ['volume', 'monograph', 'ndkmonographvolume'],
    ['chapter', 'monograph', 'ndkchapter'],
    ['supplement', 'monograph', 'ndkmonographsupplement'],
    ['page', 'periodical', 'page'],
    ['model:ndkperiodical', null, 'ndkperiodical'],
    ['ndkperiodicaltitle', null, 'ndkperiodical'],
    ['model:ndkmonographunit', 'periodical', 'ndkmonographunit'],
    ['ndkpage', null, 'page'],
    ['map', null, 'ndkmap'],
    ['unknown', 'monograph', null],
    ['title', 'unknown', null],
    ['toString', null, null],
  ])('selects %s in %s as %s', (type, hierarchy, expected) => {
    expect(resolveNdkModel(type!, hierarchy)).toBe(expected);
  });

  it('inherits hierarchy from ancestors and matches uuid prefixes', () => {
    const elements: StructureElement[] = [
      { id: 'title', type: 'title', parent_id: null, hierarchy: 'periodical' },
      { id: 'volume', type: 'volume', parent_id: 'title' },
      { id: 'uuid:issue', type: 'issue', parent_id: 'uuid:volume' },
      { id: 'supplement', type: 'supplement', parent_id: 'issue' },
    ];
    const context = ndkObjectContext('uuid:supplement', 'supplement', elements);
    expect(resolveNdkModel(context.model, context.hierarchy)).toBe('ndkperiodicalsupplement');
  });

  it('infers multipart context without explicit hierarchy and terminates on cycles', () => {
    const elements: StructureElement[] = [
      { id: 'title', type: 'title', parent_id: 'volume' },
      { id: 'volume', type: 'volume', parent_id: 'title' },
    ];
    expect(ndkObjectContext('volume', 'volume', elements).hierarchy).toBe('multipart');
    expect(ndkObjectContext('missing', 'volume', elements).hierarchy).toBeNull();
  });

  it('prefers explicit hierarchy over an inferred issue ancestor', () => {
    expect(ndkObjectContext('issue', 'issue', [
      { id: 'title', type: 'title', parent_id: null, hierarchy: 'periodical' },
      { id: 'issue', type: 'issue', parent_id: 'title' },
    ]).hierarchy).toBe('periodical');
  });
});
