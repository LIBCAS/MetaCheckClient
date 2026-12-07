import { ObjectInfo } from '../../services/metacheck-api.service';

export type ConfidenceRowClass =
  | 'app-confidence-none'
  | 'app-confidence-zero'
  | 'app-confidence-low'
  | 'app-confidence-medium'
  | 'app-confidence-high'
  | 'app-confidence-perfect';

export const LOW_CONFIDENCE_LIMIT = 0.7;
export const MEDIUM_CONFIDENCE_LIMIT = 0.9;

export const CONFIDENCE_LEVELS = [
  { id: 'none', className: 'app-confidence-none' },
  { id: 'low', className: 'app-confidence-low' },
  { id: 'medium', className: 'app-confidence-medium' },
  { id: 'high', className: 'app-confidence-high' },
  { id: 'imported', className: 'app-confidence-perfect' },
  { id: 'edited', className: 'app-confidence-zero' },
] as const;

export function confidenceRowClass(
  percentage: number | null | undefined,
  counts?: ObjectInfo['provenanceCounts'],
): ConfidenceRowClass {
  if (percentage === null || percentage === undefined || !Number.isFinite(percentage)
      || percentage < 0 || percentage > 1) {
    const actions = Object.entries(counts ?? {}).filter(([, count]) => (count ?? 0) > 0);
    if (actions.length === 1 && actions[0][0] === 'annotate') return 'app-confidence-zero';
    if (actions.length === 1 && actions[0][0] === 'import') return 'app-confidence-perfect';
    return 'app-confidence-none';
  }

  if (percentage < LOW_CONFIDENCE_LIMIT) {
    return 'app-confidence-low';
  }

  if (percentage < MEDIUM_CONFIDENCE_LIMIT) {
    return 'app-confidence-medium';
  }

  return 'app-confidence-high';
}
