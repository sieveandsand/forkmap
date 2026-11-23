/** Universal categories for every project. No weights are implied. */
export const CORE_CATEGORY_IDS = [
  'correctness',
  'performance',
  'resource',
  'operability',
  'effort',
  'risk',
] as const;
export type CoreCategory = (typeof CORE_CATEGORY_IDS)[number];
export const CORE_CATEGORIES: Record<CoreCategory, string> = {
  correctness: 'Correctness',
  performance: 'Performance',
  resource: 'Resource',
  operability: 'Operability',
  effort: 'Effort',
  risk: 'Risk',
};
/** Universal axes are optional defaults; projects may name their own mapped axes. */
export interface AxisDefinition {
  axis: string;
  label: string;
  category: CoreCategory;
}
export function axisCatalog(): AxisDefinition[] {
  return CORE_CATEGORY_IDS.map((category) => ({
    axis: category,
    label: CORE_CATEGORIES[category],
    category,
  }));
}
