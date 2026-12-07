import { BatchState, ElementInfoType } from '../services/metacheck-api.service';
import { resolveNdkModel } from '../pages/batch/ndk-profile';

type ServerValue = string | number | null | undefined;

export function batchStateKey(state: BatchState | null | undefined): string {
  return serverValueKey('batch.state', state);
}

export function elementFieldKey(field: ElementInfoType | 'uuid' | null | undefined): string {
  return serverValueKey('metadata.field', field);
}

export function objectModelKey(model: string | null | undefined, hierarchy?: string | null): string {
  const profile = model ? resolveNdkModel(model, hierarchy) : null;
  if (profile) return `proarc.model.model:${profile}`;
  return serverValueKey('object.model', model);
}

export function metadataValueKey(
  field: ElementInfoType | 'uuid' | null | undefined,
  value: ServerValue,
): string {
  if (isEmpty(value)) {
    return 'common.empty';
  }

  if (field === 'pageType' || field === 'side' || field === 'genre') {
    if (field === 'pageType' && typeof value === 'string') {
      return serverValueKey('metadata.value.pageType', value[0].toUpperCase() + value.slice(1));
    }
    return serverValueKey(`metadata.value.${field}`, value);
  }

  return String(value);
}

function serverValueKey(prefix: string, value: ServerValue): string {
  if (isEmpty(value)) {
    return 'common.empty';
  }

  return `${prefix}.${value}`;
}

function isEmpty(value: ServerValue): boolean {
  return value === null || value === undefined || value === '';
}
