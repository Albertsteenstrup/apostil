// "apostil setup": the skills where each agent app of this machine reads them, and for Claude Code the rules that allow the commands that
// read the map, the hook that has the agent describe a pull request it opened, and the hook that updates the notes after each answer. The wait hook and the hint at the start of a session are added by hand (apostil connect, apostil hint); undo still takes them away.
// Every function takes the home folder and the path, so that a test can give folders of its own. A setup for a repo adds the repo to the record in the store; its undo takes it out.

import { cpSync, existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { APP_PROGRAMS, findOnPath } from '../shared/agents';
import { tryGit } from '../shared/git';
import { storeFolder } from '../shared/store';
import { addAllowRules, addExcludeLine, addHook, AUTO_HOOK, DRAFT_LINES, HINT_HOOK, keepOutOfGit, letGitSee, PR_HOOK, READ_MAP_RULES, removeAllowRules, removeHook, settingsFile, WAIT_HOOK, type ApostilHook } from './connect-claude-code';
import { recordRepo } from './setup-record';

/** The home folder and the PATH of the person. */
export interface Machine {
  home: string;
  path: string;
}

/** What this install of Apostil brings: its skills folder and its version. */
export interface Install {
  skills: string;
  version: string;
}

/** The agent apps that setup handles, and where each reads skills, relative to a repo or to the home folder. */
export interface SetupApp {
  id: string;
  name: string;
  own: string;
  skills: string;
  globalSkills?: string; // when the global skills folder differs from the per-repo one
}
export const SETUP_APPS: SetupApp[] = [
  { id: 'claude-code', name: 'Claude Code', own: '.claude', skills: '.claude/skills' },
  { id: 'codex', name: 'Codex', own: '.codex', skills: '.agents/skills' },
  { id: 'antigravity', name: 'Antigravity', own: '.gemini/antigravity-cli', skills: '.agents/skills', globalSkills: '.gemini/config/skills' },
];

/** A skill folder that Apostil put there holds this file, with the version that put it. */
export const VERSION_FILE = '.apostil-version';

/** The last line of `apostil setup` in a terminal, where nothing can be pressed: where the press is. It gives no words to type to an agent. */
export const NEXT_STEP = 'Now open the repo in VS Code and press "Map this repo" on Apostil Home.';

/** The install that runs this code: the skills and package.json two folders above out/store. */
export function thisInstall(root = join(__dirname, '..', '..')): Install {
  return { skills: join(root, 'skills'), version: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version };
}

/** The names of the skills of an install: each folder with a SKILL.md. */
export const skillNames = (install: Install): string[] =>
  readdirSync(install.skills).filter((name) => existsSync(join(install.skills, name, 'SKILL.md'))).sort();

/** True when an app is on this machine: its command on the path, or its folder in the home folder. */
export const appIsHere = (app: SetupApp, machine: Machine): boolean =>
  !!findOnPath(APP_PROGRAMS[app.id], machine.path) || existsSync(join(machine.home, app.own));

/** What is in a skill folder: nothing, a folder that Apostil put there (with its version), or one that someone else put there. */
export type SkillThere = { kind: 'none' } | { kind: 'apostil'; version: string } | { kind: 'other'; works: boolean };
export function skillThere(folder: string): SkillThere {
  try {
    lstatSync(folder);
  } catch {
    return { kind: 'none' };
  }
  try {
    return { kind: 'apostil', version: readFileSync(join(folder, VERSION_FILE), 'utf8').trim() };
  } catch {
    return { kind: 'other', works: existsSync(join(folder, 'SKILL.md')) }; // a link made by hand to a checkout works too
  }
}

/** Where an app finds each skill: for the repo first, then for all repos. A skill that it does not find has no "there". */
export function skillsSeen(app: SetupApp, install: Install, machine: Machine, repo?: string): { name: string; there?: SkillThere; scope: string }[] {
  const places = [...(repo ? [{ base: repo, skills: app.skills, scope: 'this repo' }] : []), { base: machine.home, skills: app.globalSkills ?? app.skills, scope: 'all repos' }];
  return skillNames(install).map((name) => {
    for (const place of places) {
      const there = skillThere(join(place.base, place.skills, name));
      if (there.kind === 'apostil' || (there.kind === 'other' && there.works)) return { name, there, scope: place.scope };
    }
    return { name, scope: '' };
  });
}

/** True when an agent app of this machine sees all the skills, for the repo or for all repos. */
export const someAppSeesSkills = (install: Install, machine: Machine, repo?: string): boolean =>
  SETUP_APPS.some((app) => appIsHere(app, machine) && skillsSeen(app, install, machine, repo).every((skill) => skill.there));

/** True when setup put a skill of another version for the repo (with no repo: for all repos). After an update of the extension it runs setup again. */
export const hasOlderCopy = (install: Install, machine: Machine, repo?: string): boolean =>
  SETUP_APPS.some((app) => skillNames(install).some((name) => {
    const there = skillThere(join(repo ?? machine.home, repo ? app.skills : app.globalSkills ?? app.skills, name));
    return there.kind === 'apostil' && there.version !== install.version;
  }));

/** A path with ~ for the home folder, so that a pasted line does not show the name of the person's account. */
export const short = (path: string, home: string): string => (path === home || path.startsWith(home + sep) ? `~${path.slice(home.length)}` : path);

/** One line for a person: a word (added, removed, left, …) and what it is about. */
export const line = (word: string, text: string): string => `${word.padEnd(8)} ${text}`;

/** The skill folders that an undo looks at: those of this install, those that Apostil put there (also of another version), and any other one with its name. */
function skillsToUndo(install: Install, folder: string): string[] {
  let there: string[] = [];
  try {
    there = readdirSync(folder).filter((name) => name.startsWith('apostil-') || existsSync(join(folder, name, VERSION_FILE)));
  } catch {
    // no skills folder
  }
  return [...new Set([...skillNames(install), ...there])].sort();
}

/** The draft files that a writer left in the top folder of a repo and Git does not track. An undo leaves them, and says so. */
function draftsLeft(repo: string): string[] {
  const patterns = DRAFT_LINES.map((path) => new RegExp(`^${path.slice(1).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`)); // * is the only wildcard
  return readdirSync(repo).filter((name) => patterns.some((pattern) => pattern.test(name)) && !tryGit(repo, 'ls-files', '--', name));
}

/** Removes a folder when it is empty, and then its parent when that is empty too. */
function removeIfEmpty(folder: string, levels: number): void {
  for (let index = 0; index < levels; index++, folder = dirname(folder)) {
    try {
      if (readdirSync(folder).length) return;
      rmdirSync(folder);
    } catch {
      return;
    }
  }
}

/**
 * The path in the repo of the skills folder of an app, as Git sees it: when `.claude/skills` is a link to another folder of the repo,
 * the copies really are in that folder, and a line of the exclude file must name it. Git does not look through a link.
 */
export function skillsInRepo(repo: string, skills: string): string {
  try {
    const real = relative(realpathSync(repo), realpathSync(join(repo, skills))).split(sep).join('/');
    return real && !real.startsWith('..') && !isAbsolute(real) ? real : skills;
  } catch {
    return skills; // not there yet
  }
}

export interface SetupRun {
  install: Install;
  machine: Machine;
  repo?: string; // the top folder of a repo; with none, every repo of the person
  undo?: boolean;
  dryRun?: boolean; // with undo: the same lines, and nothing changes
  store?: string; // the store that keeps the record of the repos; by default the one of the home folder
}

/** Sets up, or with undo takes away what setup added. One line for each thing that it did or found, and whether all went well. */
export function setup({ install, machine, repo, undo, dryRun, store = storeFolder(machine.home) }: SetupRun): { lines: string[]; ok: boolean } {
  const base = repo ?? machine.home;
  const scope = repo ? short(repo, machine.home) : 'all repos';
  const write = !(undo && dryRun);
  const lines: string[] = [];
  let ok = true;

  const seenUndo = new Set<string>();
  for (const app of SETUP_APPS) {
    const here = appIsHere(app, machine);
    if (!here && !undo) {
      lines.push(line('skipped', `${app.name}: not on this machine.`));
      continue;
    }
    const skillsDir = repo ? app.skills : app.globalSkills ?? app.skills;
    const folder = join(base, skillsDir);
    if (undo && seenUndo.has(folder)) continue;
    if (undo) seenUndo.add(folder);
    for (const name of undo ? skillsToUndo(install, folder) : skillNames(install)) {
      const target = join(folder, name);
      const there = skillThere(target);
      const where = `${app.name}: the skill ${name} in ${short(folder, machine.home)}`;
      if (there.kind === 'other') {
        lines.push(line('left', `${short(target, machine.home)}: Apostil did not put it there, so it stays as it is.`));
        continue;
      }
      if (undo) {
        if (there.kind === 'none') continue;
        if (write) {
          rmSync(target, { recursive: true, force: true });
          if (repo) letGitSee(repo, [...new Set([`${skillsDir}/${name}/`, `${skillsInRepo(repo, skillsDir)}/${name}/`])]);
        }
        lines.push(line('removed', where));
        continue;
      }
      rmSync(target, { recursive: true, force: true });
      cpSync(join(install.skills, name), target, { recursive: true });
      writeFileSync(join(target, VERSION_FILE), `${install.version}\n`);
      if (repo) keepOutOfGit(repo, `${skillsInRepo(repo, skillsDir)}/${name}/`);
      const word = there.kind === 'none' ? 'added' : there.kind === 'apostil' && there.version === install.version ? 'there' : 'updated';
      lines.push(line(word, `${where}${there.kind === 'apostil' && word === 'updated' ? ` (was ${there.version})` : ''}`));
    }
    if (undo && write) removeIfEmpty(folder, skillsDir.split('/').length);
  }

  if (repo) {
    if (!undo) DRAFT_LINES.forEach((path) => addExcludeLine(repo, path));
    else {
      if (write) letGitSee(repo, DRAFT_LINES);
      for (const name of draftsLeft(repo)) lines.push(line('left', `${short(join(repo, name), machine.home)}: a draft that an agent did not save. Delete it when you do not need it.`));
    }
    if (write) recordRepo(store, repo, !undo);
  }

  const settings = settingsFile(repo, machine.home);
  const HINT = 'Claude Code: a hint at the start of each session that points the agent to the map';
  const HOOKS: [ApostilHook, string][] = [[PR_HOOK, 'Claude Code: describes a pull request after the agent opens one'], [AUTO_HOOK, 'Claude Code: updates the notes of the changed code after each answer']];
  const RULES = 'Claude Code: permission for the commands that read the map';
  const where = short(settings, machine.home);
  if (undo) {
    const removed = [
      removeHook(settings, WAIT_HOOK, write) && 'Claude Code: the hook',
      removeHook(settings, HINT_HOOK, write) && `${HINT},`,
      ...HOOKS.map(([hook, words]) => removeHook(settings, hook, write) && `${words},`),
      removeAllowRules(settings, READ_MAP_RULES, write) && `${RULES},`,
    ].filter(Boolean);
    for (const what of removed) lines.push(line('removed', `${what} in ${where}`));
    // A settings file that held only what Apostil added is gone: Git may list the path again, and an empty .claude goes too.
    if (removed.length && write && repo && !existsSync(settings)) {
      letGitSee(repo, ['.claude/settings.local.json']);
      removeIfEmpty(dirname(settings), 1);
    }
    if (!lines.length) lines.push(line('nothing', `Apostil had set up nothing for ${scope}.`));
    return { lines, ok };
  }
  if (appIsHere(SETUP_APPS[0], machine)) {
    // No hint at the start of a session (apostil hint): told to use the map first, an agent read less of the code, and its answers missed parts.
    // --undo above still takes away the hint of an earlier version.
    const rules = addAllowRules(settings, READ_MAP_RULES);
    if (repo && rules.added.length) keepOutOfGit(repo);
    if (rules.problem) lines.push(line('left', `${RULES}: ${rules.problem.replace(settings, where)}`));
    else lines.push(line(rules.added.length ? 'added' : 'there', RULES));
    ok = !rules.problem;
    for (const [apostil, words] of HOOKS) {
      const hook = addHook(settings, apostil);
      if (repo && hook.added) keepOutOfGit(repo);
      if (hook.problem) lines.push(line('left', `${words}: ${hook.problem.replace(settings, where)}`));
      else lines.push(line(hook.added ? 'added' : 'there', words));
      ok = ok && !hook.problem;
    }
  }
  if (!SETUP_APPS.some((app) => appIsHere(app, machine))) {
    lines.push(line('missing', 'No agent app on this machine. Install Claude Code, Codex or Antigravity, then run apostil setup again.'));
    return { lines, ok: false };
  }
  lines.push('', NEXT_STEP);
  return { lines, ok };
}
