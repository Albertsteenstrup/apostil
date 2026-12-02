// The record of a map run: one for a repo while its map is being written. It says which session writes the map and what is saved so far.
// The store keeps it (Store.mapRun and Store.changeMapRun), the saves of the writers add to it (store/map-run.ts), and Home shows its line (mapRunLine) and the work of each area (areaWork).

import { APP_NAMES, sessionOpens, type AgentSession } from './agents';
import { repoId } from './git';
import { timeLeft, type MapPlan, type SaveKind, type SaveTime, type TimeLeft } from './map-estimate';
import { markGroups, setsOf } from './marks';
import { areaOf, codeFiles, noteGroups, processGroups } from './note-groups';
import type { Store, StoredMap } from './store';

/** An open record with no save for this long counts as stopped. */
export const QUIET_MS = 30 * 60_000;

/** What a run saved so far. */
export interface MapRunParts {
  overview?: true;
  areas?: string[]; // the titles of the diagrams of its areas, in the order of their saves
  ofAreas?: number; // how many areas the top diagram has
  noteFiles?: number; // the files whose notes it saved
  processGroups?: string[]; // the groups whose processes it saved, as apostil process-groups names them
  foldedInto?: string[]; // the processes that fold writers wrote again, with the processes that fold into them
  marks?: string[]; // the sets whose marks it saved: "services", and the sets of the look
}

export interface MapRun {
  startedAt: string;
  savedAt?: string; // the last save of a writer, or the time that the run moved again after it stood still
  endedAt?: string;
  stopped?: true; // it ended with work left: the run of Home ended with a problem or with no map
  whole?: true; // it writes the whole map: Home started it, it saved the overview, or it goes on after a run that stopped
  home?: true; // the press of Home started it: a session with no window, or with `terminal` one in a terminal of VS Code
  terminal?: true; // the session runs in a terminal of VS Code that a person can watch and answer
  agent?: AgentSession; // the session that writes the map
  parts: MapRunParts;
  plan?: MapPlan; // the plan of the work: made when the run starts, again when the overview is saved and when the last notes are saved
  saves?: SaveTime[]; // the minute of each save of a writer on the clock of the run (workedMinutes), so that the pace of the run can be measured; at most MOST_SAVES
  stood?: number; // the milliseconds that the run stood still: it waited for an answer, was stopped by a person, or stopped before "Continue"
  stillSince?: string; // it stands still now, since its last line: its clock stops
}

/** The record keeps the times of at most this many saves. */
const MOST_SAVES = 600;

/** The kind of a save in the list of times. */
const kindOf = (save: MapSave): SaveKind => ('overview' in save ? 'o' : 'area' in save ? 'a' : 'noteFiles' in save ? 'n' : 'processGroup' in save ? 'p' : 'foldedInto' in save ? 'f' : 'm');

/** One save of a writer, as the record keeps it: the overview, an area by its title, the notes of so many files, the processes of a group, a fold, or the marks of a set. */
export type MapSave = { overview: true } | { area: string } | { noteFiles: number } | { processGroup: string } | { foldedInto: string[] } | { marks: string };

/**
 * Where a run stands. "writing": it is open and saved something in the last 30 minutes. "stopped": it ended with work left, or it writes the whole
 * map and saved nothing for 30 minutes. "done": it ended; a run that wrote only a part of a map (notes alone, as an example) and is quiet also counts as done.
 * `alive`: the window that started the run still has its program, so a long quiet time is no stop.
 */
export function mapRunState(run: MapRun, now = Date.now(), alive = false): 'writing' | 'stopped' | 'done' {
  if (run.endedAt) return run.stopped ? 'stopped' : 'done';
  if (alive || now - Date.parse(run.savedAt ?? run.startedAt) <= QUIET_MS) return 'writing';
  return run.whole ? 'stopped' : 'done';
}

/** The record that the press of Home starts at once, for a new session of an app; `session`: the id that Apostil gave it, in a terminal of VS Code. */
export const homeRun = (app: string, at: string, session?: string): MapRun =>
  ({ startedAt: at, whole: true, home: true, ...(session ? { terminal: true as const } : {}), agent: { app, ...(session ? { session } : {}) }, parts: {} });

/** A session that writes no line for this long stands still: it waits for an answer, or a person stopped it. */
export const STILL_MS = 3 * 60_000;

/** The clock of a run: the minutes that it worked up to `now`, without the time that it stood still. It does not move while the run stands still. */
export const workedMinutes = (run: MapRun, now: number): number =>
  (Math.min(now, run.stillSince ? Date.parse(run.stillSince) : now) - Date.parse(run.startedAt) - (run.stood ?? 0)) / 60_000;

/** The record of a run that works again at `at`: the time that it stood still adds to `stood`, and its quiet time starts again. */
function movesAgain(run: MapRun, at: number): MapRun {
  const { stillSince, ...rest } = run;
  return stillSince ? { ...rest, savedAt: new Date(at).toISOString(), stood: (run.stood ?? 0) + Math.max(0, at - Date.parse(stillSince)) } : run;
}

/**
 * The record after a look at the last line of its session at `now`: it stands still from that line, or works again. A save, or the press that started
 * the run, counts as a line too. Undefined when nothing changed.
 */
export function withLastLine(run: MapRun | undefined, lastLine: number, now = Date.now()): MapRun | undefined {
  if (!run || run.endedAt) return undefined;
  const last = Math.max(lastLine, Date.parse(run.savedAt ?? run.startedAt));
  const still = now - last >= STILL_MS;
  if (still === !!run.stillSince) return undefined;
  return still ? { ...run, stillSince: new Date(last).toISOString() } : movesAgain(run, last);
}

/** The record of a run of Home that goes on with the map of a run that stopped ("Continue"): the same run, which stood still from its last save. */
export function goOnRun(stopped: MapRun, app: string, at: string, session?: string): MapRun {
  const { endedAt: _ended, stopped: _stopped, ...kept } = movesAgain({ ...stopped, stillSince: stopped.stillSince ?? stopped.savedAt ?? stopped.startedAt }, Date.parse(at));
  return { ...kept, ...homeRun(app, at, session), startedAt: stopped.startedAt, parts: stopped.parts };
}

/**
 * The record after a save of a writer. With no open record, the save starts one; else it adds its part. The record names the session of the newest
 * save; a run of Home keeps its app and takes only the id of the session.
 */
export function withSave(run: MapRun | undefined, save: MapSave, agent: AgentSession | undefined, ofAreas: number | undefined, at: string): MapRun {
  const open = run && !run.endedAt && (run.stillSince || mapRunState(run, Date.parse(at)) === 'writing') ? movesAgain(run, Date.parse(at)) : undefined; // a run that stood still moves again
  const after = run && !open && mapRunState(run, Date.parse(at)) === 'stopped'; // it goes on with the map of a run that stopped
  const parts: MapRunParts = { ...open?.parts, ...(ofAreas ? { ofAreas } : {}) };
  if ('overview' in save) parts.overview = true;
  if ('area' in save) parts.areas = [...(parts.areas ?? []).filter((title) => title !== save.area), save.area];
  if ('noteFiles' in save) parts.noteFiles = (parts.noteFiles ?? 0) + save.noteFiles;
  if ('processGroup' in save) parts.processGroups = [...new Set([...(parts.processGroups ?? []), save.processGroup])];
  if ('foldedInto' in save) parts.foldedInto = [...new Set([...(parts.foldedInto ?? []), ...save.foldedInto])];
  if ('marks' in save) parts.marks = [...new Set([...(parts.marks ?? []), save.marks])];
  const session = agent?.session ?? open?.agent?.session;
  const by = open?.home ? { app: open.agent?.app ?? agent?.app ?? '', ...(session ? { session } : {}) } : agent?.session ? agent : open?.agent ?? agent;
  const startedAt = open?.startedAt ?? at;
  const minute = open ? Math.round(workedMinutes(open, Date.parse(at)) * 10) / 10 : 0; // in tenths of a minute
  const time: SaveTime = 'noteFiles' in save ? ['n', minute, save.noteFiles] : [kindOf(save), minute];
  return {
    startedAt, savedAt: at, ...(open?.whole || after || parts.overview ? { whole: true as const } : {}), ...(open?.home ? { home: true as const } : {}), ...(open?.terminal ? { terminal: true as const } : {}),
    ...(by ? { agent: by } : {}), parts, ...(open?.plan ? { plan: open.plan } : {}), ...(open?.stood ? { stood: open.stood } : {}), saves: [...(open?.saves ?? []), time].slice(-MOST_SAVES),
  };
}

/** What Home shows of a run: the share of its bar, and the minutes left. */
export type RunTime = Pick<TimeLeft, 'share'> & Partial<Pick<TimeLeft, 'minutes'>>;

/**
 * The time left of a run that writes the whole map and has a plan, at `now` (shared/map-estimate.ts); undefined for any other. From the start it comes
 * from the code lines of the repo that need notes (the plan), the same for the small model of each app; the pace of the run corrects it as work is saved.
 */
export function runTimeLeft(run: MapRun, now = Date.now()): RunTime | undefined {
  if (!run.plan || !run.whole || run.endedAt) return undefined;
  return timeLeft(run.plan, run.saves ?? [], workedMinutes(run, now));
}

/** The share of the work of a stopped run of the whole map with a plan, up to its last save; undefined for any other. */
export const stoppedShare = (run: MapRun): number | undefined =>
  (run.plan && run.whole ? timeLeft(run.plan, run.saves ?? [], workedMinutes(run, Date.parse(run.savedAt ?? run.startedAt))).share : undefined);

/** The record of a run of Home with the session that the run reports on its output. Any other record stays as it is. */
export const withSession = (run: MapRun | undefined, session: string): MapRun | undefined =>
  (run?.home && run.agent && !run.endedAt ? { ...run, agent: { ...run.agent, session } } : undefined);

/** The record with its end: `stopped` when it ended with work left. A record that ended before stays as it is. */
export const withEnd = (run: MapRun | undefined, at: string, stopped = false): MapRun | undefined =>
  (run && !run.endedAt ? { ...run, endedAt: at, ...(stopped ? { stopped: true as const } : {}) } : undefined);

// ----- the words of Home -----

/** The line of Home for a record: its words, and how to reach its session. */
export interface MapRunLine {
  state: 'writing' | 'stopped';
  words: string;
  tip?: string; // the whole id of the session and the titles of the saved areas
  opens?: 'app' | 'terminal' | 'shown'; // "Open the session" opens it in its app, in a terminal of VS Code that continues it (sessionOpens), or shows the terminal where it writes
  time?: RunTime; // while a run of the whole map writes and has a plan: the share of the bar, and the minutes left once they are measured
  share?: number; // after a stop of a run of the whole map with a plan: the share of its work that is done (stoppedShare)
  areas?: Record<string, AreaWork>; // the areas of the top diagram with work left, by node id; an area that is not named is done (homeData adds it)
  chart?: true; // hasChart: after a run that stopped the line has "Run chart"; while it writes, Home's frame holds the chart
}

/** An area of the top diagram with work left, which writers work on now; `share`: the part of its work that is done. */
export interface AreaWork { state: 'working' | 'stopped'; share: number }

const count = (number: number, word: string): string => `${number} ${word}${number === 1 ? '' : 's'}`;
const NAME_LENGTH = 40; // a longer name of a session is cut; the tip holds the id

/** The id of a session, short: the first 8 characters of a long id of hex digits. */
const shortId = (id: string): string => (/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(id) ? id.slice(0, 8) : id);

/** What a run saved so far, in words: "overview, 3 of 8 areas, notes of 40 files, processes of 2 areas, services". Empty when it saved nothing. The one place for these words. */
export function partsWords(parts: MapRunParts): string {
  const areas = parts.areas?.length ?? 0;
  const of = parts.ofAreas && areas <= parts.ofAreas ? parts.ofAreas : 0; // a diagram under an area can make more diagrams than areas
  const processAreas = new Set((parts.processGroups ?? []).map((group) => group.replace(/-[0-9a-f]{6}$/, ''))).size; // a group is named "<area>-<six hex digits>"
  const otherSets = (parts.marks ?? []).filter((set) => set !== 'services').length; // the sets of marks that the look of the repo adds
  return [
    parts.overview ? 'overview' : '',
    areas ? (of ? `${areas} of ${count(of, 'area')}` : count(areas, 'area')) : '',
    parts.noteFiles ? `notes of ${count(parts.noteFiles, 'file')}` : '',
    processAreas ? `processes of ${count(processAreas, 'area')}` : '',
    parts.marks?.includes('services') ? 'services' : '',
    otherSets ? `marks of ${count(otherSets, 'set')}` : '',
  ].filter(Boolean).join(', ');
}

/** What a session is called on a line: its name in quotes, cut when it is long, else the short id of the session, else nothing. */
export const sessionCalled = (agent: AgentSession, name?: string): string =>
  (name ? `"${name.length > NAME_LENGTH ? `${name.slice(0, NAME_LENGTH - 1)}…` : name}"` : agent.session ? shortId(agent.session) : '');

/** Which session writes the map, in words. `name` is the name of the session in its app, when it has one. */
function sessionWords(run: MapRun, name?: string): string {
  const app = run.agent && (APP_NAMES[run.agent.app] ?? run.agent.app);
  if (!app) return 'an agent session';
  const called = run.agent ? sessionCalled(run.agent, name) : '';
  if (run.home && !run.terminal) return called ? `${app} session ${called} (a session with no window)` : `a ${app} session with no window`;
  return called ? `${app} session ${called}` : `a ${app} session`;
}

/** A run by Claude Code with a known session, of Home or of his own session, whose transcripts the chart reads (shared/map-run-chart.ts). */
export const hasChart = (run: MapRun): boolean => run.agent?.app === 'claude-code' && !!run.agent.session;

/**
 * The line of Home for a record, or undefined when the run is done or there is none. `name` is the name of the session in its app; `alive` says that
 * this window started the run and its program still runs, so a long quiet time is no stop.
 * The words stay short, "Mapping…" or "Map stopped", and the tooltip says the rest; after a stop the line has only "Continue" (continueMap in
 * view/home-page.ts). While it writes, a session of the Claude desktop app or of Codex opens in its app, any other known session in a terminal that
 * continues it, and a run of Home in a terminal that this window started shows that terminal.
 */
export function mapRunLine(run: MapRun | undefined, has: { name?: string; alive?: boolean; now?: number } = {}): MapRunLine | undefined {
  if (!run) return undefined;
  const state = mapRunState(run, has.now, has.alive);
  if (state === 'done') return undefined;
  const session = sessionWords(run, has.name);
  const saved = partsWords(run.parts);
  const words = state === 'writing' ? 'Mapping…' : 'Map stopped';
  const id = run.agent?.session;
  const said = state === 'writing' ? `${session} · ${saved || 'nothing saved yet'}` : `The map run of ${session} stopped ${saved ? `after ${saved}` : 'with nothing saved'}`;
  const tip = [said, id ? `Session ${id}` : '', run.parts.areas?.length ? `Areas: ${run.parts.areas.join(', ')}` : ''].filter(Boolean).join('\n');
  const shown = run.terminal && has.alive && state === 'writing';
  const opens = state !== 'writing' ? undefined : shown ? 'shown' : run.agent && !run.home && (!id || /^[\w-]+$/.test(id)) ? sessionOpens(run.agent) : undefined;
  const time = state === 'writing' ? runTimeLeft(run, has.now) : undefined;
  const share = state === 'stopped' ? stoppedShare(run) : undefined;
  const chart = hasChart(run);
  return { state, words, ...(tip ? { tip } : {}), ...(opens ? { opens } : {}), ...(time ? { time } : {}), ...(share === undefined ? {} : { share }), ...(chart ? { chart: true as const } : {}) };
}

// ----- the work of each area, for the cards of Home while a run writes -----

let kept: { key: string; areas: Record<string, AreaWork> } | undefined; // the last answer: it reads the code files, and Home asks again on each reload

/**
 * The areas of the top diagram that have work left in a run of the whole map, by node id; an area that is not named is done. The work of an area: the notes of
 * its code files, then the processes of its group, then its services. Nothing of an area waits for another area: its notes start as soon as the overview
 * is saved, and its processes and its services as soon as its notes are saved. The record says what is saved, not which writer runs, so every area with
 * work left is "working". `share`: its part of the three that is done.
 */
export function areaWork(store: Store, folder: string, stored: StoredMap, run: MapRun): Record<string, AreaWork> {
  const key = `${stored.savedAt}|${run.savedAt ?? run.startedAt}|${folder}`;
  if (kept?.key === key) return kept.areas;
  const { map } = stored;
  const top = map.diagrams.find((diagram) => !diagram.parent);
  const total = new Map<string, number>(); // the code files of each area
  for (const file of codeFiles(folder).files) total.set(areaOf(map, file.path) ?? '', (total.get(areaOf(map, file.path) ?? '') ?? 0) + 1);
  const notes = noteGroups(folder, stored).groups;
  const needing = new Map<string, number>();
  const areaOfPath = new Map(notes.flatMap((group) => group.files.map((file) => [file.path, group.area ?? ''] as const))); // a file with parts counts once
  for (const area of areaOfPath.values()) needing.set(area, (needing.get(area) ?? 0) + 1);
  const noProcess = new Set(processGroups(map).groups.filter((group) => group.why?.includes('no process yet')).map((group) => group.area ?? ''));
  const marking = new Set(setsOf(store, repoId(folder)).flatMap((set) => markGroups(folder, map, set.id).groups.map((group) => group.area ?? '')));
  const areas: Record<string, AreaWork> = {};
  for (const area of Object.keys(top?.nodePaths ?? {})) {
    const files = total.get(area) ?? 0;
    const notesLeft = needing.get(area) ?? 0;
    const processLeft = noProcess.has(area) || (notesLeft > 0 && files > 0);
    const marksLeft = marking.has(area);
    if (!notesLeft && !processLeft && !marksLeft) continue;
    const share = ((files ? 1 - notesLeft / files : 1) + (processLeft ? 0 : 1) + (marksLeft ? 0 : 1)) / 3;
    areas[area] = { state: 'working', share: Math.round(share * 100) / 100 };
  }
  kept = { key, areas };
  return areas;
}
