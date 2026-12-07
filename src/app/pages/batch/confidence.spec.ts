import { confidenceRowClass } from './confidence';

describe('confidenceRowClass', () => {
  it('leaves a missing value white', () => {
    expect(confidenceRowClass(null)).toBe('app-confidence-none');
    expect(confidenceRowClass(undefined)).toBe('app-confidence-none');
  });

  it('does not treat legacy markers or invalid numbers as probabilities', () => {
    for (const score of [1.5, 2, NaN, Infinity, -0.1]) {
      expect(confidenceRowClass(score)).toBe('app-confidence-none');
    }
  });

  it('uses probability colors at their boundaries', () => {
    expect(confidenceRowClass(0)).toBe('app-confidence-low');
    expect(confidenceRowClass(0.69)).toBe('app-confidence-low');
    expect(confidenceRowClass(0.7)).toBe('app-confidence-medium');
    expect(confidenceRowClass(0.89)).toBe('app-confidence-medium');
    expect(confidenceRowClass(0.9)).toBe('app-confidence-high');
    expect(confidenceRowClass(1)).toBe('app-confidence-high');
  });

  it('uses blue for a manually edited value', () => {
    expect(confidenceRowClass(null, { annotate: 3 })).toBe('app-confidence-zero');
    expect(confidenceRowClass(null, { import: 3 })).toBe('app-confidence-perfect');
  });

  it('keeps automatic scores visible when only some fields are annotated', () => {
    expect(confidenceRowClass(0.2, { annotate: 2, extract: 1 })).toBe('app-confidence-low');
    expect(confidenceRowClass(null, { annotate: 2, unknown: 1 })).toBe('app-confidence-none');
    expect(confidenceRowClass(null, { annotate: 2, import: 1 })).toBe('app-confidence-none');
  });
});
