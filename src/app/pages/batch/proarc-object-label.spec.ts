import { proarcObjectLabel, proarcPageLabel } from './proarc-object-label';

const mods = (content: string) => `<mods xmlns="http://www.loc.gov/mods/v3">${content}</mods>`;

describe('ProArc object labels', () => {
  it('uses the main title, subtitle and part designation in ProArc order', () => {
    expect(proarcObjectLabel(mods('<titleInfo type="alternative"><title>Alternative</title></titleInfo><titleInfo><nonSort>The</nonSort><title>Book</title><subTitle>Subtitle</subTitle><partNumber>II</partNumber><partName>History</partName></titleInfo>'), 'ndkmonographunit'))
      .toBe('The Book: Subtitle. II. History');
  });

  it('labels periodical volumes by date and number instead of the repeated title', () => {
    expect(proarcObjectLabel(mods('<titleInfo><title>Newspaper</title><partNumber>32</partNumber></titleInfo><originInfo><dateIssued>1930</dateIssued></originInfo>'), 'ndkperiodicalvolume')).toBe('1930, 32');
  });

  it('labels issues by number and prefers a full date over a date range', () => {
    const xml = '<titleInfo><partNumber>7</partNumber></titleInfo><originInfo><dateIssued point="start">1930</dateIssued></originInfo><originInfo><dateIssued>1930-02-01</dateIssued></originInfo>';
    expect(proarcObjectLabel(mods(xml), 'ndkperiodicalissue')).toBe('7, 1930-02-01');
    expect(proarcObjectLabel(mods('<originInfo><dateIssued point="start">1930</dateIssued></originInfo>'), 'ndkperiodicalissue')).toBe('?, 1930');
    expect(proarcObjectLabel(mods(''), 'ndkperiodicalissue')).toBe('');
  });

  it('uses different part labels for monograph and periodical supplements', () => {
    const xml = mods('<titleInfo><title>Newspaper</title><partNumber>2</partNumber><partName>Supplement</partName></titleInfo>');
    expect(proarcObjectLabel(xml, 'ndkmonographsupplement')).toBe('2, Supplement');
    expect(proarcObjectLabel(xml, 'ndkperiodicalsupplement')).toBe('Newspaper: Supplement');
  });

  it('returns no label for absent, invalid or alternative-only metadata', () => {
    expect(proarcObjectLabel(null, 'ndkarticle')).toBe('');
    expect(proarcObjectLabel('<mods>', 'ndkchapter')).toBe('');
    expect(proarcObjectLabel(mods('<titleInfo type="alternative"><title>Alternative</title></titleInfo>'), 'ndkarticle')).toBe('');
  });

  it('keeps labels on one line and limits the length like ProArc', () => {
    expect(proarcObjectLabel(mods('<titleInfo><title>A\n  title</title></titleInfo>'), 'ndkmonographvolume')).toBe('A title');
    expect(proarcObjectLabel(mods(`<titleInfo><title>${'a'.repeat(2100)}</title></titleInfo>`), 'ndkarticle')).toHaveLength(2000);
  });

  it('labels pages with the printed number and translated special page type', () => {
    expect(proarcPageLabel('iv', 'normalPage', type => type)).toBe('iv');
    expect(proarcPageLabel('1', 'titlePage', () => 'Title page')).toBe('1, Title page');
    expect(proarcPageLabel(null, 'frontCover', () => 'Front cover')).toBe('?, Front cover');
    expect(proarcPageLabel(null, 'normalPage', type => type)).toBe('');
  });
});
