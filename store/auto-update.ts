// "apostil auto-update": the Stop hook of Claude Code that keeps the notes of the map up to date with the code. After an answer that changed code in a repo
// with a map, it starts the update as a process of its own and ends at once. The update (`apostil auto-update --run`) is a new Claude Code session whose
// writers check each note of the changed files (skills/apostil-map-repo/update-writer-prompt.md). Nothing shows while it works: its transcript is its only trace.
// One update at a time in a folder: an answer while one works asks for one more after it.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { newRunCommand, runEnvironment, runOptions, WRITER_AGENT } from '../shared/agents';
import { commitExists, repoIdOrNone, tryGit } from '../shared/git';
import { teamOf, teamRun, teamSentence, type Team } from '../shared/models';
import { changedCode, changedNotes, fingerprint } from '../shared/note-groups';
import { isAlive, Store, storeFolder } from '../shared/store';

/** What the last update of a folder left: the commit at its start, and the fingerprint of each code file that it listed. */
interface UpdateState {
  head?: string;
  files?: Record<string, string>;
}

/** The folder in the store for the updates of one folder (each worktree has its own): the state, the lock and the ask for one more. */
const placeOf = (store: string, folder: string): string => join(store, 'auto-update', fingerprint(folder).slice(0, 16));

function readState(store: string, folder: string): UpdateState {
  try {
    return JSON.parse(readFileSync(join(placeOf(store, folder), 'state.json'), 'utf8'));
  } catch {
    return {};
  }
}

/** The commit of the last save of the map of the repo of a folder, read without the map; undefined when it has no map. */
function commitOfMap(store: string, folder: string): string | undefined {
  const repo = repoIdOrNone(folder);
  if (!repo || !existsSync(join(store, 'apostil.sqlite'))) return undefined;
  const read = new Store(store, true);
  try {
    return read.mapCommit(repo);
  } finally {
    read.close();
  }
}

/**
 * What the update of a folder compares with: the commit at the start of the last update, else the commit of the last save of the map, else HEAD; and the
 * fingerprints that the last update listed. Undefined when the repo has no map.
 */
export function updateBase(store: string, folder: string, mapCommit = commitOfMap(store, folder)): { base: string; done: Record<string, string> } | undefined {
  if (!mapCommit) return undefined;
  const { head, files = {} } = readState(store, folder);
  return { base: [head, mapCommit].find((one) => one && commitExists(folder, one)) ?? 'HEAD', done: files };
}

/** The lock of the updates of a folder: a file with the pid of the update that works, which a dead pid frees, and a file that asks for one more update. */
export function updateLock(store: string, folder: string) {
  const place = placeOf(store, folder);
  const [lock, again] = [join(place, 'lock'), join(place, 'again')];
  const busy = (): boolean => {
    const pid = Number(existsSync(lock) && readFileSync(lock, 'utf8'));
    return pid > 0 && isAlive(pid);
  };
  return {
    busy,
    take: (): boolean => {
      if (busy()) return false;
      mkdirSync(place, { recursive: true });
      rmSync(lock, { force: true }); // an update that died left it
      try {
        writeFileSync(lock, String(process.pid), { flag: 'wx' });
        return true;
      } catch {
        return false; // another update took it at the same moment
      }
    },
    free: () => rmSync(lock, { force: true }),
    ask: (): void => {
      mkdirSync(place, { recursive: true });
      writeFileSync(again, '');
    },
    asked: () => existsSync(again),
    answer: () => rmSync(again, { force: true }),
  };
}

/** Starts `apostil auto-update --run` as a process of its own, which outlives the hook: Claude Code ends its hooks with the session. On the Node of the editor, as the launcher runs it. */
function startUpdate(folder: string): void {
  const env = { ...process.env, ...(process.env.APOSTIL_RUNS_ON === 'editor' ? { ELECTRON_RUN_AS_NODE: '1' } : {}) };
  spawn(process.execPath, [join(__dirname, 'cli.js'), 'auto-update', '--run', '--folder', folder], { detached: true, stdio: 'ignore', env }).unref();
}

/**
 * What `apostil auto-update` does with the JSON of the Stop hook (its `cwd` names the folder of the session). It starts the update when the repo has a map
 * and a code file changed since the last update; it asks for one more when an update works; else it does nothing. Never in a run that Apostil started (also an update).
 */
export function autoUpdateHook(stdin: string, env: NodeJS.ProcessEnv = process.env, store = storeFolder(), start = startUpdate): 'started' | 'asked' | undefined {
  if (env.APOSTIL_NO_WAIT) return undefined;
  try {
    const { cwd } = JSON.parse(stdin) ?? {};
    const folder = typeof cwd === 'string' ? tryGit(cwd, 'rev-parse', '--show-toplevel') : undefined;
    const from = folder ? updateBase(store, folder) : undefined;
    if (!folder || !from || !changedCode(folder, from.base, from.done).length) return undefined;
    const lock = updateLock(store, folder);
    if (lock.busy()) {
      lock.ask();
      return 'asked';
    }
    start(folder);
    return 'started';
  } catch {
    return undefined;
  }
}

/** What the lead of an update is told: the work list, one writer for each file that knows nothing but its file, and the processes that went stale. */
export const updatePrompt = (team: Team): string => [
  'Update the notes of the map of this repo for Apostil: the code of some files changed after their notes were written. Nobody waits for this run and nobody reads its answer: ask nothing, never wait for an answer, and change no code.',
  teamSentence(team, WRITER_AGENT),
  'Run `apostil note-groups --changed`. It lists the changed code files that have work: for each its `path`, how many of its notes have code that changed, and the lines of its new code. When it lists none, end. Else start one writer for each file, up to 16 at once, and give each only these three things:',
  '- the line "First run `apostil prompt update` and follow what it prints.",\n- the path of the repo folder,\n- the `path` of its file.',
  'Give a writer nothing more: no task, no session and no other notes. It judges each note only from the note and its code, then and now.',
  'When all writers have ended, run `apostil process-groups`. For each group whose `why` names stale processes, run `apostil processes --group <name>` and start one process writer with the line "First run `apostil prompt process` and follow what it prints.", the path of the repo folder, the group as process-groups printed it, and the line "These processes of your group name notes that are gone: <the ids of stale>. Write them again with the notes as they are now. Add "add": true to your JSON."',
  'End with one line: how many files and processes the writers saved.',
].filter(Boolean).join('\n\n');

/** The session of an update: a new Claude Code session with the rights of a map run, its lead on the second smallest model and its writers on the smallest (teamOf). */
export const updateCommand = (folder: string, team: Team = teamOf('claude-code')): string[] =>
  newRunCommand('claude-code', updatePrompt(team), { ...runOptions(folder, storeFolder()), diagrams: true, ...teamRun(team) })!;

/** The variables that name the session of the person: a child claude that kept them would act as that session. */
const SESSION_VARIABLE = /^CLAUDECODE$|^CLAUDE_CODE_(ENTRYPOINT|SSE_PORT|.*SESSION.*)$/;

/** Runs an agent command in a folder, with no output, and waits until it ends. Its saves keep no record of a map run (APOSTIL_AUTO_UPDATE): Home shows nothing. */
export const runToEnd = (command: string[], folder: string): Promise<void> => new Promise((done) => {
  const env = Object.fromEntries(Object.entries(runEnvironment()).filter(([name]) => !SESSION_VARIABLE.test(name)));
  spawn(command[0], command.slice(1), { cwd: folder, env: { ...env, APOSTIL_AUTO_UPDATE: '1' }, stdio: 'ignore' }).on('error', () => done()).on('close', () => done());
});

/** One update: the agent runs when a changed file has work (changedNotes); then the state keeps the commit at the start and the fingerprints of the files that it listed. */
async function updateOnce(store: string, folder: string, run: typeof runToEnd): Promise<void> {
  const repo = repoIdOrNone(folder);
  const head = tryGit(folder, 'rev-parse', 'HEAD');
  const read = new Store(store);
  const stored = repo ? read.getMap(repo) : undefined;
  read.close();
  const from = stored && updateBase(store, folder, stored.commit);
  const listed = from ? changedCode(folder, from.base, from.done) : [];
  if (!stored || !from || !head || !listed.length) return;
  if (changedNotes(folder, stored, from.base, listed).length) await run(updateCommand(folder), folder);
  const state: UpdateState = { head, files: { ...from.done, ...Object.fromEntries(listed.map((file) => [file.path, file.fingerprint])) } };
  writeFileSync(join(placeOf(store, folder), 'state.json'), JSON.stringify(state));
}

/** `apostil auto-update --run`: the update of a folder under its lock, and one more each time that a hook asked while it worked. A lock that is taken gets the ask. */
export async function autoUpdateRun(folder: string, store = storeFolder(), run = runToEnd): Promise<void> {
  const lock = updateLock(store, folder);
  if (!lock.take()) return lock.ask();
  try {
    do {
      lock.answer();
      await updateOnce(store, folder, run);
    } while (lock.asked());
  } finally {
    lock.free();
  }
  if (lock.asked()) await autoUpdateRun(folder, store, run); // a hook asked as the lock went
}
