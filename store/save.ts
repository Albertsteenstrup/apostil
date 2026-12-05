// The save: checks a draft change file against Git and stores it for the current branch.

import { basename } from 'node:path';
import { mergeAgent, type AgentSession } from '../shared/agents';
import { shapeProblems, type ChangeFile, type Diagram, type Note } from '../shared/change-file';
import { cellsIn, checkChangeFile, fileChange, inNoThingHints, pathProblem, rangesText } from '../shared/checks';
import { mapDrawing } from '../shared/comment-lines';
import { definitionsOf, gapsIn, type Gap, type Skip } from '../shared/definitions';
import { missingCode, missingLinkCode } from '../shared/diagram-code';
import { baseOf, changedFiles, commitExists, currentBranch, fileText, headCommit, repoFiles, repoId, repoRoot, tryGit, type ChangedFile } from '../shared/git';
import { codeFiles, fingerprint, partsOf } from '../shared/note-groups';
import { rawLineProblems } from '../shared/notebook';
import { linesNow, noteCodeOf } from '../shared/notes-beside-code';
import { stepKey } from '../shared/processes';
import { sameDiagramText } from '../shared/repo-diagram';
import { diagramGraph } from '../shared/diagram-graph';
import { boxOf, checkMap, downsOf, fileNotesProblems, fileNotesStyle, isSmall, mapAsChange, mapNoteProblems, mapProblems, textWording, TOP_MAP, type MapCheck, type Pin, type RepoMap } from '../shared/repo-map';
import type { CheckResult, Store } from '../shared/store';
import { freshNotes, isFileNoteKey, notesWithCode, sortedNotes, withFileNotes, withNoteCode, type NoteWithCode } from './note-code';
import { mapProcessProblems } from './processes-save';

export interface SaveResult {
  changeId?: number; // set when the draft was saved
  saved: boolean;
  problems: string[]; // why the draft is not saved: a wrong shape, or a node or an arrow of a diagram of a part, or a link between parts, with no code and no reason
  checks?: CheckResult; // set when the shape is right
  hints?: string[]; // changed lines that a diagram covers and that are in no node and no arrow; the save does not fail for them
}

/**
 * The commit that `--base` names, as its full id. On a main branch the change is then every commit after it, with what is not committed yet.
 * Refused with one sentence when it is no earlier commit of the branch.
 */
export function namedBase(folder: string, commit: string): { base: string } | { problem: string } {
  const id = tryGit(folder, 'rev-parse', '--verify', '--quiet', `${commit}^{commit}`);
  if (id && tryGit(folder, 'merge-base', '--is-ancestor', id, 'HEAD') !== undefined) return { base: id };
  return { problem: `"${commit}" is no earlier commit of the branch ${currentBranch(folder)}. Give a commit that "git log --oneline" lists, for example HEAD~1 for the commit before the latest.` };
}

/** The base of the branch in a folder: the named one (`--base`), else the stored one while Git has it, else the commit the branch started from. */
export function baseFor(store: Store, folder: string, named?: string): string {
  if (named) return named;
  const stored = store.findChange(repoId(folder), currentBranch(folder));
  return stored && commitExists(folder, stored.base) ? stored.base : baseOf(folder, currentBranch(folder));
}

/** What a writer does with a diagram of code that the base had (skills/apostil-describe-change/writer-prompt.md says the same). */
const drawOn = (path = '<path>'): string => `Draw it on the repo diagram of its code: find it with apostil diagrams --path ${path}; "of" is its id and "before" its text (apostil diagram <id>). `
  + 'When the repo has none, first add the diagram of the base code to the map with apostil add-diagram, under the area that holds the file, with "file", "symbol" and "covers". Code that is all new gets "new": true.';

/**
 * The rule of the diagrams of a repo with a map: each diagram of a change draws on a repo diagram ("of", with the text of that diagram as "before"),
 * or its code is all new ("new"; the lines of "covers" are all added lines). In a repo with no map there is nothing to draw on: only "of" is checked.
 */
function repoDiagramProblems(folder: string, base: string, file: ChangeFile, map: RepoMap | undefined, changed: ChangedFile[]): string[] {
  return (file.diagrams ?? []).flatMap((diagram) => {
    const where = `Diagram "${diagram.id}"`;
    if (diagram.of !== undefined) {
      const drawn = mapDrawing(map, diagram.of);
      if (!drawn) return [map ? `${where}: the map has no diagram "${diagram.of}". ${drawOn(diagram.file)}` : `${where}: this repo has no map, so "of" names nothing. Leave it out.`];
      if (drawn.diagram.kind !== diagram.kind) return [`${where}: its kind is ${diagram.kind}, and the repo diagram "${diagram.of}" is a ${drawn.diagram.kind} diagram. Keep the kind of the repo diagram.`];
      return sameDiagramText(diagram.before, drawn.diagram.mermaid, drawn.diagram.kind) ? [] : [`${where}: "before" is not the text of the repo diagram "${diagram.of}". Run apostil diagram ${diagram.of} and copy its text into "before".`];
    }
    if (!map) return [];
    if (!diagram.new) return [`${where} names no repo diagram in "of" and is not "new". ${drawOn(diagram.file)}`];
    if (!diagram.covers || !diagram.file) return [];
    const { added } = fileChange(folder, base, diagram.file, changed);
    const old = Array.from({ length: diagram.covers[1] - diagram.covers[0] + 1 }, (_, at) => diagram.covers![0] + at).filter((line) => !added.some(([first, last]) => first <= line && line <= last));
    return old.length ? [`${where}: lines ${rangesText(old)} of ${diagram.file} were there before the change, so its code is not all new. ${drawOn(diagram.file)}`] : [];
  });
}

/**
 * Runs the shape check, the rule that a place in a notebook names a cell, the rule that each node and arrow of a diagram of a part and each link between parts has code or a reason,
 * the rule of the repo diagrams (with the stored `map` of the repo), the file check and the line check. Saves nothing.
 * `leaveOut` is a path that is no file of the change: the untracked draft file that was given.
 * The rules hold for a new save: a stored description that breaks them still opens.
 */
export function checkDraft(folder: string, draft: unknown, base = baseOf(folder, currentBranch(folder)), leaveOut?: string, map?: RepoMap): SaveResult {
  const shape = shapeProblems(draft);
  if (shape.length > 0) return { saved: false, problems: shape };
  const file = draft as ChangeFile;
  const changed = changedFiles(folder, base).filter((entry) => entry.path !== leaveOut);
  const cells = cellsIn(folder, base, changed);
  // A note or a place in a notebook names a cell and the lines inside it, never lines of the raw file.
  const problems = [...missingLinkCode(file), ...(file.diagrams ?? []).flatMap(missingCode), ...rawLineProblems(file, (path, removed) => !!cells(path, removed)), ...repoDiagramProblems(folder, base, file, map, changed)];
  const hints = inNoThingHints(folder, base, file, changed);
  return { saved: false, problems, checks: checkChangeFile(folder, base, file, changed), ...(hints.length ? { hints } : {}) };
}

/** Checks a draft and stores it as the change of the current branch. The given agent fields go over the stored agent. A draft that fails the shape check or the rule is not stored. */
export function saveDraft(store: Store, folder: string, draft: unknown, agent: Partial<AgentSession> = {}, leaveOut?: string, named?: string): SaveResult {
  const base = baseFor(store, folder, named);
  const result = checkDraft(folder, draft, base, leaveOut, store.getMap(repoId(folder))?.map);
  if (!result.checks || result.problems.length) return result;
  const stored = store.findChange(repoId(folder), currentBranch(folder));
  // A description of later commits of the branch takes the place of the one before it (a main branch, commit after commit): the notes of that one are
  // kept, so that they still stand beside their code. A description that is saved again for the same commits takes the place of its own notes.
  if (stored && stored.base !== base && tryGit(folder, 'merge-base', '--is-ancestor', stored.head, base) !== undefined) store.keepNotes(stored, true);
  const changeId = store.saveChange({
    repoId: repoId(folder), folder: repoRoot(folder), branch: currentBranch(folder),
    base, head: headCommit(folder), file: draft as ChangeFile, checks: result.checks, agent: mergeAgent(stored?.agent, agent),
    noteCode: noteCodeOf(folder, draft as ChangeFile, base), // the text of the noted lines, so that the notes find their code after a merge
  });
  return { ...result, changeId, saved: true };
}

// ----- the map of a repo -----

export interface SaveMapResult {
  saved: boolean;
  problems: string[]; // why the map has a wrong shape
  checks?: MapCheck; // set when the shape is right
  opensFrom?: string; // an added diagram: the node of its parent that opens it on Home, in words
}

/**
 * Runs the shape check, the map check, and the check of the notes of `noted` (all diagrams by default; for an added diagram, only that one). Saves nothing.
 * A note with a problem keeps the map from being saved, as a note that would never stand beside its code.
 */
export function checkMapDraft(folder: string, draft: unknown, around?: Diagram, noted = (draft as RepoMap | null)?.diagrams ?? [], notedFiles = (draft as RepoMap | null)?.fileNotes ?? []): SaveMapResult {
  const problems = mapProblems(draft);
  if (problems.length > 0) return { saved: false, problems };
  return { saved: false, problems: mapNoteProblems(folder, noted, notedFiles), checks: checkMap(folder, draft as RepoMap, around) };
}

/**
 * Checks a map and stores it as the map of the repo, with the text of the lines of its notes. It takes the place of the old map and the notes of its diagrams.
 * The notes of files stay (and the files that have none), unless the draft holds its own; the pins stay. Nothing is stored when the shape or a note is wrong.
 */
export function saveMapDraft(store: Store, folder: string, draft: unknown): SaveMapResult {
  const result = checkMapDraft(folder, draft);
  if (!result.checks || result.problems.length) return result;
  const map = draft as RepoMap;
  let problems: string[] = [];
  store.updateMap(repoId(folder), headCommit(folder), (stored) => {
    const own = map.fileNotes !== undefined;
    const kept = own ? {} : Object.fromEntries(Object.entries(stored?.noteCode ?? {}).filter(([key]) => isFileNoteKey(key)));
    const fileNotes = own ? map.fileNotes : stored?.fileNotes;
    const noNotes = map.noNotes ?? stored?.noNotes;
    const skips = map.skips ?? stored?.skips;
    // The processes stay, unless the draft holds its own (the made-up example): those are checked as the processes of a writer are.
    const flow: Partial<RepoMap> = map.processes !== undefined ? map : stored ?? {};
    if (map.processes !== undefined) problems = mapProcessProblems(folder, { ...map, fileNotes });
    if (problems.length) return undefined;
    // The marks stay too, with the files that their writers read: the writers of marks save them, not the map.
    const marked: Partial<RepoMap> = map.marks !== undefined ? map : stored ?? {};
    const { fileNotes: _notes, noNotes: _none, skips: _skips, processes: _processes, handoffs: _handoffs, notInProcess: _aside, marks: _marks, markedFiles: _read, iconRefused: _refused, pins: _pins, ...rest } = map;
    const full: RepoMap = {
      ...rest, ...(fileNotes?.length ? { fileNotes } : {}), ...(noNotes ? { noNotes } : {}), ...(skips ? { skips } : {}),
      ...(flow.processes ? { processes: flow.processes } : {}), ...(flow.handoffs ? { handoffs: flow.handoffs } : {}), ...(flow.notInProcess ? { notInProcess: flow.notInProcess } : {}),
      ...(marked.marks ? { marks: marked.marks } : {}), ...(marked.markedFiles ? { markedFiles: marked.markedFiles } : {}), ...(marked.iconRefused ? { iconRefused: marked.iconRefused } : {}),
      ...(stored?.pins ? { pins: stored.pins } : {}),
    };
    return withNoteCode(full, { ...noteCodeOf(folder, mapAsChange(map.diagrams, own ? map.fileNotes : [])), ...kept });
  });
  return problems.length ? { saved: false, problems, checks: result.checks } : { ...result, saved: true };
}

/** Adds one diagram to the stored map, or replaces the one with the same id. Needs a stored map and a "parent". Nothing is stored when the shape is wrong. */
/** Where Home opens an added diagram, in words: the node of its parent, with its tab when the node opens more than one diagram of its own. */
function opensFrom(map: RepoMap, added: Diagram, parent: Diagram, node: string): string {
  const name = `the node "${diagramGraph(parent).nodes[node] ?? node}" of "${parent.id}"`;
  if (isSmall(added)) return `The card of ${name} counts it with the other diagrams of one function or file. That count opens it.`;
  const { down } = downsOf(map.diagrams)(parent.id, node);
  return down.length > 1 ? `${name[0].toUpperCase()}${name.slice(1)} opens it, in tab ${down.indexOf(added.id) + 1} of ${down.length}.` : `${name[0].toUpperCase()}${name.slice(1)} opens it.`;
}

export function addDiagramToMap(store: Store, folder: string, diagram: unknown): SaveMapResult {
  let result: SaveMapResult = { saved: false, problems: [] };
  store.updateMap(repoId(folder), headCommit(folder), (stored) => {
    if (!stored) {
      result = { saved: false, problems: ['This repo has no saved map. Save one with apostil save-map.'] };
      return undefined;
    }
    const added = diagram as Diagram | null;
    if (!added?.parent) {
      result = { saved: false, problems: ['The diagram needs "parent". Only apostil save-map writes the top diagram.'] };
      return undefined;
    }
    // The notes of the other diagrams keep the text of their lines from their own save; the added diagram brings its own.
    const kept = Object.fromEntries(Object.entries(stored.noteCode ?? {}).filter(([key]) => !key.startsWith(`${added.id}/`)));
    const map: RepoMap = { ...stored, diagrams: [...stored.diagrams.filter((other) => other.id !== added.id), added] };
    result = checkMapDraft(folder, map, added, [added], []);
    if (!result.checks || result.problems.length) return undefined;
    // A path of the added diagram that does not exist in this folder refuses it: the diagram belongs to another repo, or its writer guessed.
    const missing = result.checks.badPaths.filter((line) => line.startsWith(`Diagram "${added.id}",`));
    if (missing.length) {
      result = { ...result, problems: missing };
      return undefined;
    }
    // Home opens the diagram from the node of its parent that holds the most of its paths (boxOf); a diagram that no node holds opens from nowhere.
    const parent = map.diagrams.find((one) => one.id === added.parent);
    const node = parent && boxOf(map.diagrams, added);
    if (parent && !node) {
      result = { ...result, problems: [`No node of the diagram "${parent.id}" holds a path of the diagram "${added.id}", so Home opens it from nowhere. Give it the paths of the code that it draws, inside the paths of one node of "${parent.id}".`] };
      return undefined;
    }
    result = { ...result, saved: true, ...(parent && node ? { opensFrom: opensFrom(map, added, parent, node) } : {}) };
    return withNoteCode(map, { ...kept, ...noteCodeOf(folder, mapAsChange([added])) });
  });
  return result;
}

/** What `apostil pin`, the helper and Home ask: a node of a diagram or a path, the diagram to pin it to (the top map by default), and `off` to unpin. */
export interface PinAsk {
  diagram?: string;
  node?: string;
  path?: string;
  to?: string;
  off?: boolean;
}

type PinResult = { saved: boolean; problems: string[]; pins?: Pin[] };

/** Pins a box to a level of the map, in place of a pin there that shares a path with it; with `off`, takes those pins off, also of a diagram that is gone. Gives the pins after it. */
export function pinBox(store: Store, folder: string, ask: PinAsk): PinResult {
  let result: PinResult = { saved: false, problems: [] };
  store.updateMap(repoId(folder), headCommit(folder), (stored) => {
    const fail = (problem: string): undefined => { result = { saved: false, problems: [problem] }; return undefined; };
    if (!stored) return fail('This repo has no saved map. Save one with apostil save-map.');
    const target = stored.diagrams.find((one) => (ask.to === undefined ? !one.parent : one.id === ask.to));
    const source = stored.diagrams.find((one) => one.id === ask.diagram);
    const paths = ask.diagram === undefined ? (ask.path ? [ask.path] : undefined) : source?.nodePaths?.[ask.node ?? ''];
    if (!target && !ask.off) return fail(`The map has no diagram "${ask.to}". apostil diagrams lists them.`);
    if (!paths?.length) return fail(ask.diagram === undefined ? 'Name a diagram and its node, or a path.' : `The map has no diagram "${ask.diagram}" with a node "${ask.node}" that has paths.`);
    if (source && target === source) return fail(`The node "${ask.node}" is on the diagram "${source.id}" already. Pin it to a diagram above it.`);
    const missing = ask.off ? undefined : paths.map((path) => pathProblem(folder, path)).find(Boolean);
    if (missing) return fail(missing);
    const on = target && !target.parent ? TOP_MAP : ask.to ?? TOP_MAP;
    const title = source ? diagramGraph(source).nodes[ask.node!] ?? ask.node! : basename(paths[0]);
    const pins = [...(stored.pins ?? []).filter((pin) => pin.on !== on || !pin.paths.some((path) => paths.includes(path))), ...(ask.off ? [] : [{ title, paths, on, ...(source ? { from: source.title } : {}) }])];
    const { pins: _old, ...rest } = stored;
    result = { saved: true, problems: [], pins };
    return { ...rest, ...(pins.length ? { pins } : {}) };
  });
  return result;
}

// ----- the notes of files -----

export interface AddNotesResult {
  saved: boolean;
  problems: string[];
  notes?: number; // the notes of this JSON that were saved
  files?: number; // the files that this JSON replaced the notes of
  style?: string[]; // words of the saved notes that may break the rules (fileNotesStyle): a warning, the notes are saved
  skipsLeftOut?: SkipLeftOut[]; // the skips that were not kept: the notes are saved all the same
  gaps?: Gap[]; // the code of the saved files that has no note and no skip: at most 30, the most used first
  waiting?: string[]; // an update: the files that changed after note-groups listed them, not saved; the next update lists them again
}

/** A skip that add-notes did not keep, with the reason in one short sentence. */
interface SkipLeftOut {
  file: unknown; // as the writer gave it: a skip with a wrong shape is left out too
  lines: unknown;
  reason: string;
}

/** What `apostil add-notes` is given. */
interface NotesDraft {
  notes?: Note[];
  files?: string[]; // files with no code worth a note
  ranges?: { file: string; from: number; to: number }[]; // the writer wrote only these lines of a long file
  skip?: unknown[]; // code that needs no note, each with why; a skip that is no item of "gaps" is left out
  fingerprints?: Record<string, string>; // an update: each file with its fingerprint as `apostil note-groups --changed` listed it
  gone?: string[]; // an update: the keys of the listed notes whose code is gone; they stay as they are
}

const MOST_GAPS = 30;

const isList = (value: unknown, each: (one: unknown) => boolean): boolean => Array.isArray(value) && value.every(each);
const isRange = (one: any): boolean => typeof one?.file === 'string' && Number.isInteger(one.from) && Number.isInteger(one.to) && one.from >= 1 && one.from <= one.to;
const isSkip = (one: any): boolean => typeof one?.file === 'string' && Array.isArray(one.lines) && one.lines.length === 2 && one.lines.every(Number.isInteger);

/** The problems of the JSON itself, before the notes are read: its shape, and a file or a range that is no file of the repo. */
function notesDraftProblems(folder: string, draft: unknown): string[] {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return ['The JSON must be an object: { "notes": [ ... ], "files": [ ... ]?, "ranges": [ ... ]?, "skip": [ ... ]? }.'];
  const { notes, files, ranges, skip, fingerprints, gone } = draft as Record<string, unknown>;
  const problems: string[] = [];
  if (!Array.isArray(notes)) problems.push('"notes" must be a list of notes. Write an empty list when no file has a note.');
  if (files !== undefined && !isList(files, (one) => typeof one === 'string')) problems.push('"files" must be a list of paths: the files that have no code worth a note.');
  if (ranges !== undefined && !isList(ranges, isRange)) problems.push('"ranges" must be a list of { "file", "from", "to" }, with "from" and "to" counted from 1.');
  if (skip !== undefined && !Array.isArray(skip)) problems.push('"skip" must be a list of { "file", "lines": [first, last], "why" }, with "file" and "lines" from an item of "gaps".');
  if (fingerprints !== undefined && (typeof fingerprints !== 'object' || !isList(Object.values(fingerprints ?? 0), (one) => typeof one === 'string'))) problems.push('"fingerprints" must be an object of path and fingerprint, copied from apostil note-groups --changed.');
  if (gone !== undefined && !isList(gone, (one) => typeof one === 'string')) problems.push('"gone" must be a list of the keys of notes, copied from apostil note-groups --changed.');
  if (problems.length) return problems;
  const known = new Set(repoFiles(folder) ?? []);
  const named = [...((files as string[] | undefined) ?? []), ...((ranges as { file: string }[] | undefined) ?? []).map((range) => range.file)];
  return [...new Set(named.filter((path) => !known.has(path)))].map((path) => `The file ${path} is no file of the repo: Git ignores it, or it does not exist. Name a file that Git tracks, or a new file that Git does not ignore.`);
}

/**
 * Keeps a skip that names the lines of a function, method or class of a file of the repo (an item of "gaps") and has a why of one short sentence.
 * Every other skip is left out, with its reason: a skip never keeps the notes from being saved.
 */
function sortSkips(folder: string, skips: unknown[]): { kept: Skip[]; leftOut: SkipLeftOut[] } {
  const kept: Skip[] = [];
  const leftOut: SkipLeftOut[] = [];
  const known = skips.length ? new Set(repoFiles(folder) ?? []) : new Set<string>();
  for (const one of skips as Skip[]) {
    const isDefinition = isSkip(one) && known.has(one.file) && definitionsOf(one.file, fileText(folder, one.file) ?? '').some(({ lines }) => lines[0] === one.lines[0] && lines[1] === one.lines[1]);
    const reason = !isSkip(one) ? 'It needs "file" and "lines": [first, last], copied from an item of "gaps".'
      : !isDefinition ? 'These lines are no function, method or class of the file, so they are no item of "gaps".'
      : typeof one.why !== 'string' || !one.why.trim() ? 'It has no "why", one short sentence that says why the code needs no note.'
      : textWording(one.why, 'Skip').length ? 'Its "why" is not one sentence of at most 20 words with no semicolon.'
      : undefined;
    if (reason) leftOut.push({ file: one?.file, lines: one?.lines, reason });
    else kept.push({ file: one.file, lines: one.lines, why: one.why });
  }
  return { kept, leftOut };
}

/** A note of a file with ranges must start inside one of them: a class that starts in a part of a long file and goes on after it keeps its last line. */
function outsideRanges(notes: Note[], ranges: NonNullable<NotesDraft['ranges']>): string[] {
  return notes.flatMap((note) => {
    const own = ranges.filter((range) => range.file === note.file);
    return own.length && !own.some((range) => note.lines[0] >= range.from && note.lines[0] <= range.to)
      ? [`Note "${note.title}": its lines ${note.lines[0]}-${note.lines[1]} of ${note.file} start outside your lines (${own.map((range) => `${range.from}-${range.to}`).join(', ')}). Write only the notes that start in your lines.`] : [];
  });
}

/**
 * A file that note-groups cuts into parts is written by one writer for each part, at the same time. A save that names it (a note or a path of "files") with no range
 * of it would replace the notes of every part, so it is refused. A file of one part is saved whole.
 */
function wholeSplitFiles(folder: string, named: string[], ranges: NonNullable<NotesDraft['ranges']>): string[] {
  return [...new Set(named)].filter((path) => !ranges.some((range) => range.file === path)).flatMap((path) => {
    const parts = partsOf(path, fileText(folder, path) ?? '');
    return parts.length > 1 ? [`${path} is cut into parts (${parts.map(([from, to]) => `${from}-${to}`).join(', ')}): save with "ranges" inside your part, never the whole file.`] : [];
  });
}

/**
 * Adds notes of files to the stored map. It replaces the notes of every file that the draft names (a file of a note, or a path of "files"), and of a file with "ranges" only the notes that start in a range;
 * a file cut into parts needs "ranges" (wholeSplitFiles). The notes of other files stay. The store reads, changes and writes the map in one step, so writers at the same time keep each other's notes. Nothing is stored when a note has a problem.
 * An update (with "fingerprints") saves the notes of a file only while its text is the one that note-groups --changed listed. Of such a file only the notes
 * whose code is no longer at their lines go, but those whose key is in "gone": the notes of the draft take their place (updatedNote).
 */
export function addNotesToMap(store: Store, folder: string, draft: unknown): AddNotesResult {
  let result: AddNotesResult = { saved: false, problems: [] };
  let check = (): Gap[] => [];
  store.updateMap(repoId(folder), headCommit(folder), (stored) => {
    if (!stored) {
      result = { saved: false, problems: ['This repo has no saved map. Save one with apostil save-map.'] };
      return undefined;
    }
    const shape = notesDraftProblems(folder, draft);
    const { notes: written = [], files = [], ranges = [], skip: given = [], fingerprints, gone = [] } = (shape.length ? {} : draft) as NotesDraft;
    const texts = new Map(Object.keys(fingerprints ?? {}).map((path) => [path, fileText(folder, path) ?? '']));
    const updated = new Set([...texts].filter(([path, text]) => fingerprint(text) === fingerprints![path]).map(([path]) => path));
    const notes = fingerprints ? written.filter((note) => updated.has(note.file)) : written;
    const waiting = fingerprints ? [...new Set([...texts.keys(), ...written.map((note) => note.file)])].filter((path) => !updated.has(path)) : [];
    // Each note is checked as the note of a diagram is, and the JSON alone must keep the rules of the notes of files.
    const sound = shape.length ? shape : fileNotesProblems(notes, 'The notes'); // a note with a wrong shape is not read further
    const wholes = [...(fingerprints ? [] : notes.map((note) => note.file)), ...files];
    const problems = sound.length ? sound : [...wholeSplitFiles(folder, wholes, ranges), ...mapNoteProblems(folder, [], notes), ...outsideRanges(notes, ranges)];
    if (problems.length) {
      result = { saved: false, problems };
      return undefined;
    }
    const named = new Set([...wholes, ...ranges.map((range) => range.file)]);
    const inRanges = (file: string, line: number): boolean => !ranges.some((range) => range.file === file) || ranges.some((range) => range.file === file && line >= range.from && line <= range.to);
    const replaced = (note: Pick<Note, 'file' | 'lines'>): boolean => named.has(note.file) && inRanges(note.file, note.lines[0]);
    // An update keeps the notes of a listed file that stand and those in "gone"; the draft's notes take the place of the others, and their lines: a note that
    // stands moves from them to its lines now, a gone note there goes.
    const lines = new Map([...updated].map((path) => [path, texts.get(path)!.split('\n')]));
    const taken = new Set(notes.map(stepKey));
    const updatedNote = (one: NoteWithCode): NoteWithCode[] => {
      const key = stepKey(one.note);
      const now = one.code && linesNow(one.note, one.code, lines.get(one.note.file)!);
      if (now && taken.has(key) && one.note.cell === undefined) return [{ ...one, note: { ...one.note, lines: now } }];
      return !one.code || now || (gone.includes(key) && !taken.has(key)) ? [one] : [];
    };
    const kept = notesWithCode(stored).flatMap((one) => (replaced(one.note) ? [] : updated.has(one.note.file) ? updatedNote(one) : [one]));
    const all = sortedNotes([...kept, ...freshNotes(folder, notes)]);
    const total = fileNotesProblems(all.map((one) => one.note), 'The notes of the file', false); // the notes of other files stay as they were written
    if (total.length) {
      result = { saved: false, problems: total };
      return undefined;
    }
    const { kept: skip, leftOut } = sortSkips(folder, given);
    // A file that a writer called empty is not asked for again while its text stays the same.
    const noNotes = Object.fromEntries([
      ...Object.entries(stored.noNotes ?? {}).filter(([path]) => !named.has(path)),
      ...files.filter((path) => !notes.some((note) => note.file === path) && !ranges.some((range) => range.file === path)).map((path) => [path, fingerprint(fileText(folder, path) ?? '')]),
    ]);
    // A skip stays with the notes of its file: a save that names the file replaces it, as it replaces the notes.
    const skips = [...(stored.skips ?? []).filter((one) => !replaced(one) && !skip.some((other) => other.file === one.file && other.lines.join() === one.lines.join())), ...skip];
    const { noNotes: _oldNone, skips: _oldSkips, ...rest } = stored;
    const style = fileNotesStyle(notes);
    result = { saved: true, problems: [], notes: notes.length, files: named.size + updated.size, ...(style.length ? { style } : {}), ...(leftOut.length ? { skipsLeftOut: leftOut } : {}), ...(waiting.length ? { waiting } : {}) };
    // The gaps are found after the store is written, so that other writers do not wait for them. A set-aside file has none.
    const saved = all.map((one) => one.note);
    const paths = [...new Set([...named, ...skip.map((one) => one.file)])].filter((path) => !noNotes[path]);
    check = () => gapsIn(paths.map((path) => ({ path, text: fileText(folder, path) ?? '' })), saved, skips, () => codeFiles(folder).files, inRanges).slice(0, MOST_GAPS);
    return withFileNotes({ ...rest, ...(Object.keys(noNotes).length ? { noNotes } : {}), ...(skips.length ? { skips } : {}) }, all);
  });
  const gaps = result.saved ? check() : [];
  return gaps.length ? { ...result, gaps } : result;
}
