/** Stable categories shared by software and embedded projects. No weights are implied. */
export const CORE_CATEGORY_IDS = [
  'correctness-safety',
  'performance',
  'resource-footprint',
  'operability',
  'delivery-effort',
  'risk',
] as const;
export type CoreCategory = (typeof CORE_CATEGORY_IDS)[number];
export const CORE_CATEGORIES: Record<CoreCategory, string> = {
  'correctness-safety': 'Correctness and safety',
  performance: 'Performance',
  'resource-footprint': 'Resource footprint',
  operability: 'Operability',
  'delivery-effort': 'Delivery effort',
  risk: 'Risk',
};
export const DOMAIN_PACK_IDS = ['embedded', 'web'] as const;
export type DomainPack = (typeof DOMAIN_PACK_IDS)[number];
export interface AxisDefinition {
  axis: string;
  label: string;
  category: CoreCategory;
}
export const DOMAIN_PACKS: Record<DomainPack, readonly AxisDefinition[]> = {
  embedded: [
    { axis: 'embedded.power', label: 'Power budget', category: 'resource-footprint' },
    { axis: 'embedded.flash-ram', label: 'Flash / RAM', category: 'resource-footprint' },
    { axis: 'embedded.determinism', label: 'Real-time determinism', category: 'performance' },
    { axis: 'embedded.unit-cost', label: 'Volume unit cost', category: 'resource-footprint' },
    { axis: 'embedded.certification', label: 'Certification considerations', category: 'risk' },
    { axis: 'embedded.supply-chain', label: 'Supply chain', category: 'risk' },
  ],
  web: [
    { axis: 'web.scale-cost', label: 'Scale cost', category: 'resource-footprint' },
    { axis: 'web.consistency', label: 'Consistency', category: 'correctness-safety' },
    { axis: 'web.security-privacy', label: 'Security / privacy', category: 'risk' },
  ],
};
export function axisCatalog(packs: readonly DomainPack[] = []): AxisDefinition[] {
  return [
    ...CORE_CATEGORY_IDS.map((category) => ({
      axis: category,
      label: CORE_CATEGORIES[category],
      category,
    })),
    ...[...new Set(packs)].flatMap((pack) => DOMAIN_PACKS[pack]),
  ];
}
