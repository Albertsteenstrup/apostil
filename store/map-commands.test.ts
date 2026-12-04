// Tests for the store of the map, add-diagram, and the map commands through the command line.

import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { headCommit, repoId } from '../shared/git';
import type { RepoMap } from '../shared/repo-map';
import { Store } from '../shared/store';
import { makeTestRepo, runApostil, tempFolder, testChangeFile } from '../shared/test-repo';
import { addDiagramToMap, saveDraft, saveMapDraft } from './save';

const testMap = (title = 'The test repo'): RepoMap => ({
  format: 1,
  diagrams: [{ id: 'top', kind: 'flow', title, mermaid: 'flowchart LR\n  code --> docs', nodePaths: { code: ['src/'], docs: ['README.md'] } }],
});
const areaDiagram = (id: string, paths: string[] = ['src/app.py']) =>
  ({ id, kind: 'flow', title: `Area ${id}`, mermaid: 'flowchart LR\n  a --> b', parent: 'top', nodePaths: { a: paths, b: ['README.md'] } });

test('a new save of the map replaces the old one and keeps the commit; add-diagram adds, replaces and keeps the diagrams of earlier adds, says the node that opens each, and refuses a diagram with no parent, a path that does not exist, no node of its parent that holds a path, a repo with no map and a wrong shape', () => {
  const store = new Store(tempFolder('apostil-home-'));
  const repo = makeTestRepo();
  const id = repoId(repo.folder);
  assert.match(addDiagramToMap(store, repo.folder, areaDiagram('one')).problems[0], /no saved map/);
  assert.equal(store.getMap(id), undefined);

  assert.equal(saveMapDraft(store, repo.folder, testMap('First')).saved, true);
  assert.equal(saveMapDraft(store, repo.folder, testMap('Second')).saved, true);
  const stored = store.getMap(id);
  assert.equal(stored?.map.diagrams[0].title, 'Second');
  assert.equal(stored?.commit, headCommit(repo.folder));
  assert.ok(stored?.savedAt);
  assert.equal(saveMapDraft(store, repo.folder, { format: 1, diagrams: [] }).saved, false);
  assert.equal(store.getMap(id)?.map.diagrams[0].title, 'Second');

  saveMapDraft(store, repo.folder, testMap());
  const { parent, ...top } = areaDiagram('other');
  assert.match(addDiagramToMap(store, repo.folder, top).problems[0], /parent/);
  assert.equal(addDiagramToMap(store, repo.folder, { ...areaDiagram('x'), mermaid: 5 }).saved, false);
  assert.equal(addDiagramToMap(store, repo.folder, null).saved, false);
  assert.match(addDiagramToMap(store, repo.folder, areaDiagram('elsewhere', ['view/media/page.js'])).problems[0], /The path view\/media\/page\.js does not exist/);
  assert.deepEqual(store.getMap(id)?.map.diagrams.map((diagram) => diagram.id), ['top']);
  const first = addDiagramToMap(store, repo.folder, areaDiagram('one'));
  // The area leaves out src/new_tool.py, a file under the paths of the node of the top map that it hangs under.
  assert.deepEqual(first, { saved: true, problems: [], checks: { badPaths: [], badNodes: [], badParents: [], topMaps: [], sharedFiles: [], uncovered: { count: 1, paths: ['src/new_tool.py'] } }, opensFrom: 'The node "code" of "top" opens it.' });
  // A second diagram of the same node takes a tab of its card; a diagram that no node of its parent holds would open from nowhere.
  assert.equal(addDiagramToMap(store, repo.folder, areaDiagram('two')).opensFrom, 'The node "code" of "top" opens it, in tab 2 of 2.');
  assert.match(addDiagramToMap(store, repo.folder, { ...areaDiagram('lost'), nodePaths: { a: ['generated/'], b: ['generated/'] } }).problems[0], /^No node of the diagram "top" holds a path of the diagram "lost", so Home opens it from nowhere\./);
  assert.deepEqual(store.getMap(id)?.map.diagrams.map((diagram) => diagram.id), ['top', 'one', 'two']);
  addDiagramToMap(store, repo.folder, { ...areaDiagram('one'), title: 'New title' });
  assert.deepEqual(store.getMap(id)?.map.diagrams.map((diagram) => [diagram.id, diagram.title]), [['top', 'The test repo'], ['two', 'Area two'], ['one', 'New title']]);
  // A diagram of one function, which a change file adds: its file places it, and the card of its node counts it.
  const start = { id: 'start-flow', kind: 'flow', title: 'How the app starts', parent: 'top', file: 'src/app.py', symbol: 'start', covers: [1, 2], mermaid: 'flowchart TD\n  a --> b', nodeLines: { a: [1, 1], b: [2, 2] } };
  assert.match(addDiagramToMap(store, repo.folder, start).opensFrom ?? '', /^The card of the node "code" of "top" counts it/);
  store.close();
  repo.remove();
});

test('the map commands print what the contract says', () => {
  const repo = makeTestRepo();
  const home = tempFolder('apostil-home-');
  const drafts = tempFolder('apostil-draft-');
  const apostil = (...args: string[]) => runApostil([...args, '--folder', repo.folder], { env: { APOSTIL_HOME: home } });
  const area = join(drafts, 'area.json');
  writeFileSync(area, JSON.stringify(areaDiagram('one', ['nope/'])));

  assert.equal(apostil('map').status, 1);
  assert.equal(apostil('add-diagram', area).status, 1); // no map yet
  const material = JSON.parse(apostil('map-material').stdout);
  assert.deepEqual(material.rootFiles, ['README.md']);
  assert.deepEqual(material.folders.map((folder: { path: string; files: number }) => [folder.path, folder.files]), [['generated/', 1], ['src/', 2]]);
  assert.equal(material.folders[1].largest[0].path, 'src/app.py');
  assert.equal(material.folders[1].largest[0].lines, 6);
  assert.equal(material.map, null);

  const bad = join(drafts, 'bad.json');
  writeFileSync(bad, JSON.stringify({ ...testMap(), diagrams: [{ ...testMap().diagrams[0], nodePaths: { code: ['nope/'] } }] }));
  const checked = apostil('check-map', bad);
  assert.equal(checked.status, 0);
  assert.equal(JSON.parse(checked.stdout).saved, false);
  assert.equal(JSON.parse(checked.stdout).checks.badPaths.length, 1);
  assert.equal(apostil('save-map', join(drafts, 'bad.json')).status, 0);
  assert.equal(apostil('map').status, 0); // a map with a bad path is stored, as a change file with a bad note is

  const draft = join(drafts, 'map.json');
  writeFileSync(draft, JSON.stringify(testMap()));
  const saved = JSON.parse(apostil('save-map', draft).stdout);
  // The top map leaves out generated/api.json: a note with the count and the path, not a refusal.
  assert.deepEqual(saved, { saved: true, problems: [], checks: { badPaths: [], badNodes: [], badParents: [], topMaps: [], sharedFiles: [], uncovered: { count: 1, paths: ['generated/'] } } });

  const shown = JSON.parse(apostil('map').stdout);
  assert.equal(shown.notes, 0);
  assert.equal(shown.notedFiles, 0);
  assert.match(shown.hint, /2 code files need notes\. Notes on the code as it is come with the map and need no change and no commit/); // an agent that is asked for notes reads this
  assert.equal(shown.map.diagrams[0].id, 'top');
  assert.equal(shown.commit, headCommit(repo.folder));
  assert.equal(JSON.parse(apostil('map-material').stdout).map.map.diagrams[0].id, 'top');

  const wrong = join(drafts, 'wrong.json');
  writeFileSync(wrong, JSON.stringify({ format: 2 }));
  const refused = apostil('save-map', wrong);
  assert.equal(refused.status, 1);
  assert.equal(JSON.parse(refused.stdout).saved, false);

  const store = new Store(home);
  saveDraft(store, repo.folder, testChangeFile());
  store.close();
  const found = JSON.parse(apostil('diagrams-of', 'src/app.py').stdout);
  assert.deepEqual(found.map((entry: { level: string }) => entry.level), ['map', 'change', 'function']);
  assert.equal(found[0].diagram.id, 'top');
  assert.equal(found[0].diagram.mermaid, undefined);
  assert.deepEqual(found[0].lit, ['code']);
  assert.equal(JSON.parse(apostil('diagrams-of', 'src/app.py', '--full').stdout)[0].diagram.mermaid, 'flowchart LR\n  code --> docs');
  assert.deepEqual(JSON.parse(apostil('diagrams-of', 'nothing.txt').stdout), []);
  assert.equal(apostil('diagrams-of').status, 1);

  // add-diagram refuses a diagram with a path that does not exist, and names the path.
  const added = apostil('add-diagram', area);
  assert.equal(added.status, 1);
  assert.equal(JSON.parse(added.stdout).saved, false);
  assert.match(JSON.parse(added.stdout).problems[0], /^Diagram "one", node "\w+": The path nope\/ does not exist\.$/);
  assert.equal(JSON.parse(apostil('map').stdout).map.diagrams.length, 1);
  repo.remove();
});

test('every writer gets the rule of plain commands, and the lead starts a writer again after a refused command and never tells it to stop', () => {
  const skill = (path: string): string => readFileSync(join(__dirname, '..', '..', 'skills', path), 'utf8');
  const rules = skill('apostil-describe-change/text-rules.md');
  // The last section of the text rules, which every writer of a map run and of a description gets in full.
  assert.match(rules, /## How to run commands\n[^#]*one command alone[^#]*Never stop before your part is saved[^#]*$/);
  assert.ok(rules.includes('`apostil notes` takes several paths at once'));
  const lead = skill('apostil-map-repo/SKILL.md');
  assert.ok(lead.includes('Run each of your own commands alone, as its own Bash call'));
  assert.ok(lead.includes('    Run each command as its own plain Bash call: one `apostil` command alone, no `;`, no pipe, no loop.\n'));
  assert.ok(lead.includes('Never tell a writer to stop.'));
  assert.ok(skill('apostil-map-repo/notes-writer-prompt.md').includes('`skipsLeftOut`')); // the name that add-notes prints
});

test('apostil why: one plain line for each path, notes or path only, with the line of .apostilignore that decides, else the reason of the rule', () => {
  const repo = makeTestRepo();
  repo.write('.apostilignore', '# What Apostil maps\nlegacy/\n!config/*.json\n');
  repo.write('legacy/old.py', 'def old():\n    return 0\n');
  repo.write('config/schema.json', '{ "type": "object" }\n');
  repo.write('dist/app.min.js', 'var a=1;\n');
  const why = runApostil(['why', 'config/schema.json', 'legacy/old.py', 'src/app.py', 'dist/app.min.js', 'README.md', 'gone.py', '--folder', repo.folder], { env: { APOSTIL_HOME: tempFolder('apostil-home-') } });
  assert.equal(why.status, 0);
  assert.deepEqual(why.stdout.trimEnd().split('\n'), [
    'config/schema.json  notes · .apostilignore line 3: !config/*.json',
    'legacy/old.py  path only · .apostilignore line 2: legacy/',
    'src/app.py  notes · a code file',
    'dist/app.min.js  path only · generated, by its name',
    'README.md  path only · not a code file (its ending)',
    'gone.py  path only · not in the repo (Git ignores it, or it does not exist)',
  ]);
  repo.remove();
});
