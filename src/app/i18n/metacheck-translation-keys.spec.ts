import { metadataValueKey } from './metacheck-translation-keys';

describe('metadataValueKey', () => {
  it('returns translation keys for representative page values', () => {
    expect(metadataValueKey('genre', 'reprePage')).toBe('metadata.value.genre.reprePage');
    expect(metadataValueKey('genre', 'page')).toBe('metadata.value.genre.page');
  });

  it('maps MODS page type casing to the existing translations', () => {
    expect(metadataValueKey('pageType', 'frontCover')).toBe('metadata.value.pageType.FrontCover');
    expect(metadataValueKey('pageType', 'normalPage')).toBe('metadata.value.pageType.NormalPage');
  });
});
