import { engineDescription } from './engine-description';

describe('engineDescription', () => {
  const description = 'CS\r\nČeský popis.\r\n\r\nDalší odstavec.\r\n\r\nEN\r\nEnglish description.\r\n\r\nAnother paragraph.';

  it('selects Czech and preserves paragraph breaks', () => {
    expect(engineDescription(description, 'cs')).toBe('Český popis.\n\nDalší odstavec.');
  });

  it('selects English for a regional locale', () => {
    expect(engineDescription(description, 'en-US')).toBe('English description.\n\nAnother paragraph.');
  });

  it('keeps descriptions without language markers', () => {
    expect(engineDescription(' Plain description. ', 'cs')).toBe('Plain description.');
  });

  it('handles missing descriptions and unavailable languages', () => {
    expect(engineDescription(null, 'cs')).toBe('');
    expect(engineDescription('EN\nEnglish only.', 'cs')).toBe('English only.');
  });
});
