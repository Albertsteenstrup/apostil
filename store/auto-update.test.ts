// Tests for "apostil auto-update": the decisions of the Stop hook, the lock of the updates of a folder with its one more update, the work list of
// note-groups --changed, and the save of an update with add-notes. No real agent runs: the tests give their own spawn and agent.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Note } from '../shared/change-file';
import { repoId } from '../shared/git';
import { changedCode, changedNotes, fingerprint } from '../shared/note-groups';
import type { RepoMap } from '../shared/repo-map';
import { Store } from '../shared/store';
import { makeTestRepo, runApostil, tempFolder } from '../shared/test-repo';
import { autoUpdateHook, autoUpdateRun, updateBase, updateLock } from './auto-update';
import { runMapCommand } from './map-commands';
import { addNotesToMap, saveMapDraft } from './save';

const HOLDS = 'src/library/lending/hold_service.py';
const PLACE = ['def place_hold(book, member):', '    if book.on_loan:', '        return queue(book, member)', '    return lend(book, member)'];
const CANCEL = ['def cancel_hold(hold):', '    hold.active = False', '    return hold'];
const text = (...blocks: string[][]): string => `${blocks.map((block) => block.join('\n')).join('\n\n\n')}\n`;
const note = (lines: [number, number], title: string, words: string): Note => ({ file: HOLDS, lines, title, text: words });
const NOTES = [note([1, 4], 'Place a hold', 'Queues the member when the book is on loan, else lends it.'), note([7, 9], 'Cancel a hold', 'Marks the hold as no longer active.')];
const topMap = (): RepoMap => ({ format: 1, diagrams: [{ id: 'top', kind: 'flow', title: 'The library', mermaid: 'flowchart LR\n  lending --> docs', nodePaths: { lending: ['src/'], docs: ['README.md'] } }] });

/** A repo with the made-up hold service and a map with its two notes, saved at the last commit. */
function setup() {
  const repo = makeTestRepo();
  repo.write(HOLDS, text(PLACE, CANCEL));
  repo.commit('holds');
  const home = tempFolder('apostil-home-');
  const store = new Store(home);
  assert.equal(saveMapDraft(store, repo.folder, topMap()).saved, true);
  assert.equal(addNotesToMap(store, repo.folder, { notes: NOTES }).saved, true);
  return { repo, home, store, done: () => (store.close(), repo.remove()) };
}

test('apostil auto-update starts the update only when code of a repo with a map changed since the last update, never in a run that Apostil started, and asks for one more while an update works', () => {
  const { repo, home, done } = setup();
  const started: string[] = [];
  const hook = (env: NodeJS.ProcessEnv = {}, cwd = repo.folder) => autoUpdateHook(JSON.stringify({ session_id: 'made-up', cwd }), env, home, (folder) => started.push(folder));
  assert.equal(hook(), undefined); // nothing changed since the map
  repo.write('README.md', '# Library\n');
  assert.equal(hook(), undefined); // no code changed
  repo.write(HOLDS, text(PLACE, [...CANCEL.slice(0, 2), '    hold.save()', CANCEL[2]]));
  assert.equal(hook({ APOSTIL_NO_WAIT: '1' }), undefined); // a run that Apostil started, also the update itself
  assert.equal(hook({}, join(repo.folder, 'src')), 'started'); // the session may work in a folder inside the repo
  assert.deepEqual(started, [repo.folder]);
  const empty = tempFolder('apostil-home-');
  assert.equal(autoUpdateHook(JSON.stringify({ cwd: repo.folder }), {}, empty, () => started.push(empty)), undefined); // no store yet
  new Store(empty).close();
  assert.equal(autoUpdateHook(JSON.stringify({ cwd: repo.folder }), {}, empty, () => started.push(empty)), undefined); // a store with no map of this repo
  for (const bad of ['', 'not json', 'null', '{}', JSON.stringify({ cwd: join(repo.folder, 'no-such-folder') })]) assert.equal(autoUpdateHook(bad, {}, home, () => started.push(bad)), undefined, bad);

  // While an update works, the hook asks for one more and starts none.
  const lock = updateLock(home, repo.folder);
  assert.equal(lock.take(), true);
  assert.equal(hook(), 'asked');
  assert.equal(lock.asked(), true);
  assert.deepEqual(started, [repo.folder]);
  // The command prints nothing and ends with code 0, also with no input; the update that works gets the ask, so no update starts here.
  for (const input of ['', 'not json', JSON.stringify({ cwd: empty }), JSON.stringify({ cwd: repo.folder })]) {
    const run = spawnSync(process.execPath, [join(__dirname, 'cli.js'), 'auto-update'], { input, encoding: 'utf8', env: { ...process.env, APOSTIL_HOME: home }, timeout: 10_000 });
    assert.deepEqual([run.status, run.stdout, run.stderr], [0, '', ''], input);
  }
  done();
});

test('one update at a time in a folder: an ask while it works gives one more update after it, a run that finds the lock taken only asks, and a dead pid frees the lock', async () => {
  const { repo, home, done } = setup();
  const commands: string[][] = [];
  repo.write(HOLDS, text(PLACE, [...CANCEL.slice(0, 2), '    hold.save()', CANCEL[2]]));
  await autoUpdateRun(repo.folder, home, async (command) => {
    commands.push(command);
    if (commands.length > 1) return;
    repo.write(HOLDS, text([...PLACE.slice(0, 3), '    return lend(book, member, days=21)'], CANCEL)); // the session changes the code again, and its hook asks
    updateLock(home, repo.folder).ask();
  });
  assert.equal(commands.length, 2);
  assert.deepEqual(commands[0].slice(0, 2), ['claude', '-p']); // a new Claude Code session, with no person
  assert.match(commands[0][2], /Run `apostil note-groups --changed`/);
  assert.equal(updateLock(home, repo.folder).busy(), false);
  assert.equal(updateLock(home, repo.folder).asked(), false);
  // The update keeps what it listed: the same code starts nothing again, not even the agent.
  assert.equal(autoUpdateHook(JSON.stringify({ cwd: repo.folder }), {}, home, () => assert.fail('started')), undefined);
  await autoUpdateRun(repo.folder, home, async () => assert.fail('an agent ran'));

  // A run that finds the lock taken runs nothing and asks for one more.
  const lock = updateLock(home, repo.folder);
  lock.take();
  repo.write(HOLDS, text(PLACE));
  await autoUpdateRun(repo.folder, home, async () => assert.fail('an agent ran'));
  assert.equal(lock.asked(), true);
  // A lock that a program left when it died is free.
  lock.free();
  const script = `require(${JSON.stringify(join(__dirname, 'auto-update.js'))}).updateLock(${JSON.stringify(home)}, ${JSON.stringify(repo.folder)}).take()`;
  assert.equal(spawnSync(process.execPath, ['-e', script]).status, 0);
  assert.equal(lock.busy(), false);
  assert.equal(lock.take(), true);
  done();
});

test('note-groups --changed lists each changed code file with the notes whose code changed, then and now, and its new code; a note whose code only moved is not listed, and a file that the last update listed is left out', () => {
  const { repo, home, store, done } = setup();
  const RENEW = ['def renew_hold(hold, days):', '    hold.until += days', '    return hold.until'];
  repo.write(HOLDS, text(['from library import lend, queue'], PLACE, [...CANCEL.slice(0, 2), '    hold.save()', CANCEL[2]], RENEW));
  repo.write('src/library/lending/fines.py', 'def fine(days):\n    return days * 10\n'); // a new file
  const from = updateBase(home, repo.folder)!;
  const files = changedNotes(repo.folder, store.getMap(repoId(repo.folder))!, from.base, changedCode(repo.folder, from.base, from.done));
  assert.deepEqual(files, [
    { path: 'src/library/lending/fines.py', fingerprint: fingerprint('def fine(days):\n    return days * 10\n'), notes: [], newCode: [[1, 2]] },
    {
      path: HOLDS, fingerprint: fingerprint(text(['from library import lend, queue'], PLACE, [...CANCEL.slice(0, 2), '    hold.save()', CANCEL[2]], RENEW)),
      // place_hold moved by three lines and stands; cancel_hold changed: its function now, from its first line to its end.
      notes: [{ key: `${HOLDS}:7-9`, title: 'Cancel a hold', text: 'Marks the hold as no longer active.', was: CANCEL, now: [...CANCEL.slice(0, 2), '    hold.save()', CANCEL[2]], at: [10, 13] }],
      newCode: [[1, 3], [12, 12], [14, 18]], // the import, the added line, and renew_hold with the blank lines before it
    },
  ]);
  // The command: the lead gets the counts, a writer that names its file gets its notes.
  const run = (...paths: string[]) => runMapCommand(store, 'note-groups', paths[0] ?? '', repo.folder, { changed: true, more: paths.slice(1) }).output;
  assert.deepEqual(run(), { files: [{ path: 'src/library/lending/fines.py', notes: 0, newCode: [[1, 2]] }, { path: HOLDS, notes: 1, newCode: [[1, 3], [12, 12], [14, 18]] }] });
  assert.deepEqual(run(HOLDS), { files: [files[1]] });
  assert.deepEqual(JSON.parse(runApostil(['note-groups', '--changed', HOLDS, '--folder', repo.folder], { env: { APOSTIL_HOME: home } }).stdout), { files: [files[1]] });
  // A file whose fingerprint the last update listed is left out; a change after it is listed again.
  assert.deepEqual(changedCode(repo.folder, from.base, { [HOLDS]: files[1].fingerprint }).map((file) => file.path), ['src/library/lending/fines.py']);
  done();
});

test('add-notes of an update saves a file only while its text is the one that note-groups listed: its notes whose code changed go but those in "gone", the notes that stand stay, Home records no map run, and a file that changed since waits', () => {
  const { repo, home, store, done } = setup();
  const id = repoId(repo.folder);
  const draft = join(repo.folder, 'apostil-notes-update-holds.json');
  const save = (given: object) => {
    writeFileSync(draft, JSON.stringify(given));
    return runMapCommand(store, 'add-notes', draft, repo.folder, {}, { APOSTIL_AUTO_UPDATE: '1' }).output as Record<string, unknown>;
  };
  const notes = () => store.getMap(id)!.map.fileNotes?.map((one) => [one.title, one.lines]);
  const PLACE_NOW = [...PLACE.slice(0, 3), '    hold = lend(book, member)', '    return hold'];
  const now = text(PLACE_NOW); // place_hold changed, cancel_hold is gone
  repo.write(HOLDS, now);
  const kept = { ...NOTES[0], lines: [1, 5] };
  const said = save({ notes: [kept], fingerprints: { [HOLDS]: fingerprint(now) }, gone: [`${HOLDS}:7-9`] });
  assert.deepEqual([said.saved, said.notes, said.files, said.waiting], [true, 1, 1, undefined]);
  // The gone note stays as it was, for the notes beside the diff; the kept note stands at its lines now, with their code.
  assert.deepEqual(notes(), [['Place a hold', [1, 5]], ['Cancel a hold', [7, 9]]]);
  assert.deepEqual(store.getMap(id)!.map.noteCode?.['@files/0'], PLACE_NOW);
  assert.deepEqual(store.getMap(id)!.map.noteCode?.['@files/1'], CANCEL);
  assert.equal(store.mapRun(id), undefined);

  // Without "gone", a note whose code changed goes; the notes that stand stay.
  assert.equal(save({ notes: [], fingerprints: { [HOLDS]: fingerprint(now) } }).saved, true);
  assert.deepEqual(notes(), [['Place a hold', [1, 5]]]);
  // A note of the draft on the old lines of a note that stands moves that note to its lines now.
  const FIND = ['def find_hold(book):', '    for hold in book.holds:', '        if hold.active:', '            return hold', '    return None'];
  const later = text(FIND, PLACE_NOW);
  repo.write(HOLDS, later);
  assert.equal(save({ notes: [note([1, 5], 'Find the active hold', 'Returns the first active hold of the book, or None.')], fingerprints: { [HOLDS]: fingerprint(later) } }).saved, true);
  assert.deepEqual(notes(), [['Find the active hold', [1, 5]], ['Place a hold', [8, 12]]]);
  // A file that changed after note-groups listed it is not saved, and waits for the next update.
  repo.write(HOLDS, `${later}# more\n`);
  const late = save({ notes: [note([1, 5], 'Look up a hold', 'Returns the first active hold.')], fingerprints: { [HOLDS]: fingerprint(later) } });
  assert.deepEqual([late.saved, late.notes, late.waiting], [true, 0, [HOLDS]]);
  assert.deepEqual(notes(), [['Find the active hold', [1, 5]], ['Place a hold', [8, 12]]]);
  done();
});
