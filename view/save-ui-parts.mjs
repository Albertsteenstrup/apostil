// Saves the diagram "ui-parts" in the map of this repo: one box for each look kind, in a box for each area, with the picture of the part
// that the browser check took. The boxes that VS Code draws have no picture. The other rules of the look stay. Build first (npm run build).
//   node view/browser/ui-parts.mjs --pictures <folder> && node view/save-ui-parts.mjs <folder>

import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const folder = path.join(process.argv[2] ?? '', 'ui-parts');
const parts = JSON.parse(readFileSync(path.join(folder, 'parts.json'), 'utf8'));
const cli = path.join(repo, 'out/store/cli.js');
/** The answer of an apostil command in this repo; a refused command answers too, with exit code 1. */
const apostil = (...args) => {
  try { return JSON.parse(execFileSync(process.execPath, [cli, ...args], { cwd: repo, encoding: 'utf8' })); }
  catch (error) { return JSON.parse(error.stdout); }
};
const stop = (what, answer) => { console.error(what, JSON.stringify(answer.problems ?? answer, null, 1)); process.exit(1); };

const DIAGRAM = 'ui-parts';
const words = (key) => key[0].toUpperCase() + key.slice(1).replaceAll('-', ' ');
const nodeOf = (kind) => `k_${kind.replaceAll('-', '_')}`;
const areaOf = (area) => `area_${area.replaceAll('-', '_')}`;
const areas = Map.groupBy(Object.entries(parts), ([, part]) => part.area);
const AREAS_IN_A_COLUMN = 3;
const columns = Array.from({ length: Math.ceil(areas.size / AREAS_IN_A_COLUMN) }, (_, at) => [...areas.keys()].slice(at * AREAS_IN_A_COLUMN, (at + 1) * AREAS_IN_A_COLUMN)).filter((column) => column.length > 1);

// Home opens, from a box, the diagram under it whose paths meet the paths of the box the most: under the box of the folder of the pages.
const diagrams = apostil('map').map?.diagrams ?? [];
const pages = diagrams.find((one) => one.id !== DIAGRAM && Object.values(one.nodePaths ?? {}).some((paths) => paths.includes('view/media/')));
if (!pages) stop('No diagram of the map has a box with the path view/media/.', {});
const diagram = {
  id: DIAGRAM, kind: 'flow', title: 'UI parts: each part that a person sees, by area', parent: pages.id,
  mermaid: ['flowchart TB', ...[...areas].flatMap(([area, kinds]) => [
    `  subgraph ${areaOf(area)}["${words(area)}"]`,
    ...kinds.map(([kind, part]) => `    ${nodeOf(kind)}["${words(kind)}${part.none ? ' (VS Code)' : ''}"]`), '  end',
  ]), ...columns.map((column) => `  ${column.map(areaOf).join(' ~~~ ')}`)].join('\n') + '\n',
  nodePaths: Object.fromEntries(Object.entries(parts).map(([kind, part]) => [nodeOf(kind), [part.code]])),
};
const draft = path.join(folder, `${DIAGRAM}.json`);
writeFileSync(draft, JSON.stringify(diagram));
const saved = apostil('add-diagram', draft);
if (!saved.saved) stop('The diagram was not saved:', saved);

const rules = Object.entries(parts).filter(([, part]) => !part.none).map(([kind, part]) => {
  const picture = `apostil-look-part-${kind}.png`;
  copyFileSync(path.join(folder, `${kind}.png`), path.join(repo, picture));
  const scale = Math.round(Math.max(0.1, Math.min(0.5, 480 / (2 * part.size[0]))) * 1000) / 1000;
  return { pick: { kind: 'node', diagram: DIAGRAM, nodes: [nodeOf(kind)] }, content: { picture, scale }, window: { width: 720, sections: ['files', { title: words(kind), blocks: [{ picture }] }] } };
});
const look = apostil('look');
const kept = (look.look === 'default' ? [] : look.rules).filter((rule) => rule.pick?.diagram !== DIAGRAM);
writeFileSync(path.join(repo, 'apostil-look.json'), JSON.stringify({ sets: look.look === 'default' ? [] : look.sets, rules: [...kept, ...rules] }, null, 1));
const checked = apostil('set-look', '--check', 'apostil-look.json');
if (!checked.ok) stop('The look has problems:', checked);
const set = apostil('set-look', 'apostil-look.json');
if (!set.saved) stop('The look was not saved:', set);
console.log(`Saved the diagram "${DIAGRAM}" with ${Object.keys(parts).length} parts in ${areas.size} areas, and ${rules.length} pictures; ${kept.length} other rules of the look stay.`);
