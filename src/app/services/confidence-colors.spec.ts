import { applyConfidenceColors, CONFIDENCE_COLOR_KEYS } from './confidence-colors';

describe('installation confidence colors', () => {
  it('sets only configured colors and preserves unrelated application styles', () => {
    const target = document.createElement('div');
    target.style.setProperty('--mat-sys-primary', '#123456');
    applyConfidenceColors({ low: '#ff0000', edited: ' #AbC ', unexpected: '#ffffff' }, target);
    expect(target.style.getPropertyValue('--app-confidence-low')).toBe('#ff0000');
    expect(target.style.getPropertyValue('--app-confidence-edited')).toBe('#AbC');
    expect(target.style.getPropertyValue('--app-confidence-high')).toBe('');
    expect(target.style.getPropertyValue('--app-confidence-unexpected')).toBe('');
    expect(target.style.getPropertyValue('--mat-sys-primary')).toBe('#123456');
  });

  it('keeps stylesheet defaults for absent or invalid installation settings', () => {
    const target = document.createElement('div');
    for (const config of [undefined, null, '', [], { low: '#12', medium: 12, high: 'invalid', imported: 'transparent' }]) {
      applyConfidenceColors(config, target);
    }
    expect(target.style.length).toBe(0);
  });

  it('supports overrides for every shared confidence category', () => {
    const target = document.createElement('div');
    applyConfidenceColors(Object.fromEntries(CONFIDENCE_COLOR_KEYS.map(key => [key, '#102030'])), target);
    for (const key of CONFIDENCE_COLOR_KEYS) {
      expect(target.style.getPropertyValue(`--app-confidence-${key}`)).toBe('#102030');
    }
  });
});
