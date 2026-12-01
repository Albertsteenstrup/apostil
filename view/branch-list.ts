// The local branches that the menu of the branch name lists on the page of a change: each with the lines and files that it changed
// against its base, and the age of its last commit. A main branch is left out: it is what the others are compared with.

import { baseOf, currentBranch, mainBranches, repoId, tryGit } from '../shared/git';
import type { Store } from '../shared/store';
import { ageOf } from './list-rows';

export interface BranchRow {
  name: string;
  added: number;
  removed: number;
  files: number;
  age: string;
  current: boolean; // checked out in the open folder: its diff holds the edits that are not committed yet
  described: boolean; // the store has a change of this branch
}

const MOST = 30; // the newest branches; an old repo can have hundreds

/** The branches with a diff against their base, the newest commit first. */
export function branchRows(folder: string, store: Store): BranchRow[] {
  const open = currentBranch(folder);
  const mains = mainBranches(folder);
  const repo = repoId(folder);
  const refs = (tryGit(folder, 'for-each-ref', '--sort=-committerdate', '--format=%(refname:short)%09%(committerdate:iso-strict)', 'refs/heads') ?? '').split('\n').filter(Boolean);
  const rows: BranchRow[] = [];
  for (const ref of refs) {
    const [name, date] = ref.split('\t') as [string, string];
    if (mains.includes(name)) continue;
    const current = name === open;
    const numstat = (tryGit(folder, 'diff', '--numstat', baseOf(folder, name), ...(current ? [] : [name])) ?? '').split('\n').filter(Boolean);
    if (!numstat.length) continue;
    const sum = (at: number) => numstat.reduce((total, line) => total + (Number(line.split('\t')[at]) || 0), 0);
    let described = false;
    try { described = !!store.findChange(repo, name); } catch { /* no store for this folder */ }
    rows.push({ name, added: sum(0), removed: sum(1), files: numstat.length, age: ageOf(date), current, described });
    if (rows.length === MOST) break;
  }
  return rows;
}
