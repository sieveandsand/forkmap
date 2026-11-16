import { validateGraph, type GraphPayload } from '@forkmap/core';

const modules = import.meta.glob<{ default: unknown }>('../../../../examples/*.forkmap.json');

export interface ExampleInfo {
  id: string;
  title: string;
  blurb: string;
}

export const EXAMPLES: ExampleInfo[] = [
  {
    id: 'caiman-growing-boards',
    title: 'Caiman · Growing boards',
    blurb: 'Four settled design decisions with the alternatives that lost, and why.',
  },
  {
    id: 's32k344-keyless-entry',
    title: 'S32K344 · Wireless keyless entry',
    blurb: 'Radio access, relay defense, secure key logic and parked-vehicle power.',
  },
];

export async function loadExample(id: string): Promise<GraphPayload | null> {
  const key = Object.keys(modules).find((path) => path.endsWith(`/${id}.forkmap.json`));
  const loader = key ? modules[key] : undefined;
  if (!loader) return null;
  const json = (await loader()).default;
  const result = validateGraph(json);
  const source = { name: `${id}.forkmap.json` };
  return result.ok
    ? { status: 'ok', graph: result.graph, warnings: result.warnings, source }
    : { status: 'invalid', errors: result.errors, warnings: result.warnings, source };
}
