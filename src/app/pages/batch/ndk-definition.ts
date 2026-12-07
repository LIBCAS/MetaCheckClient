export interface NdkStep { name: string; attributes?: Readonly<Record<string, string>>; }
export interface NdkOption { value: string; labelKey: string; showCode?: boolean; }
export interface NdkDefinition {
  id: string;
  kind: 'group' | 'text' | 'attribute';
  path: readonly NdkStep[];
  attribute?: string;
  labelKey: string;
  usage?: string;
  required?: boolean;
  max?: number;
  defaultValue?: string;
  defaultAttributes?: Readonly<Record<string, string>>;
  description?: string;
  options?: readonly NdkOption[];
  children?: readonly NdkDefinition[];
  multiline?: boolean;
  fixed?: boolean;
  cols?: number;
}
export type NdkProfile = 'rda' | 'aacr' | 'page';
