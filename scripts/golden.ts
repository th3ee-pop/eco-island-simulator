import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {simulate, type Action, type Scenario, type Snapshot} from '../src/simulation.ts';

export const CASES: Record<string, [number, Scenario, Action[]]> = {
  'drought-731': [731, 'drought', []],
  'crowding-731': [731, 'crowding', []],
  'drought-731-plant-water': [731, 'drought', [{tool: 'plant', cell: 5}, {tool: 'water', cell: 20}]],
  'crowding-731-deer-wolf': [731, 'crowding', [{tool: 'deer', cell: 12}, {tool: 'wolf', cell: 30}]],
  'drought-12': [12, 'drought', []],
  'crowding-507': [507, 'crowding', []],
};

export function fingerprint(s: Snapshot): string {
  const core = {
    round: s.round, weather: s.weather, nextId: s.nextId, events: s.events,
    cells: s.cells.map(c => [c.id, c.grass, c.water]),
    animals: s.animals.map(a => [a.id, a.species, a.cell, a.energy, a.age]),
  };
  return createHash('sha256').update(JSON.stringify(core)).digest('hex').slice(0, 16);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out: Record<string, string[]> = {};
  for (const [name, [seed, sc, acts]] of Object.entries(CASES)) out[name] = simulate(seed, sc, [...acts]).map(fingerprint);
  writeFileSync(fileURLToPath(new URL('../src/golden.json', import.meta.url)), JSON.stringify(out, null, 2) + '\n');
}
