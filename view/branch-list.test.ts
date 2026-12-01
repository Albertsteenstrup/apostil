// Tests for the menu of the branch name: the branches with their counts, and the page of a branch that is not checked out.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { checkChangeFile } from '../shared/checks';
import { baseOf, headCommit, repoId } from '../shared/git';
import { branchPage } from '../shared/page-data';
import { Store } from '../shared/store';
import { makeTestRepo, tempFolder, testChangeFile } from '../shared/test-repo';
import { branchRows } from './branch-list';

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=Made Up', '-c', 'user.email=made@up.example', ...args], { cwd, encoding: 'utf8' }).trim();

test('the menu lists each branch with commits that main does not have, the open one with its edits that are not committed, and leaves out main and a branch with no diff', () => {
  const repo = makeTestRepo();
  const store = new Store(tempFolder('apostil-home-'));
  try {
    git(repo.folder, 'checkout', '-q', '-b', 'other', 'main');
    repo.write('docs/other.md', 'one\ntwo\n');
    repo.commit('other');
    git(repo.folder, 'branch', 'empty', 'main');
    git(repo.folder, 'checkout', '-q', 'feature');
    repo.write('README.md', '# Test\nnot committed\n');
    const base = baseOf(repo.folder, 'feature');
    store.saveChange({ repoId: repoId(repo.folder), folder: repo.folder, branch: 'feature', base, head: headCommit(repo.folder), file: testChangeFile(), checks: checkChangeFile(repo.folder, base, testChangeFile()) });

    const rows = branchRows(repo.folder, store);
    const named = Object.fromEntries(rows.map((row) => [row.name, row]));
    assert.deepEqual(rows.map((row) => row.name).sort(), ['feature', 'other']);
    assert.deepEqual({ ...named.feature, age: '' }, { name: 'feature', added: 9, removed: 1, files: 4, age: '', current: true, described: true });
    assert.deepEqual({ ...named.other, age: '' }, { name: 'other', added: 2, removed: 0, files: 1, age: '', current: false, described: false });

    const page = branchPage(repo.folder, [], store, {}, 'other');
    assert.deepEqual({ branch: page.branch, head: page.head, files: page.files.map((file) => file.path) }, { branch: 'other', head: git(repo.folder, 'rev-parse', 'other'), files: ['docs/other.md'] });
    assert.equal(branchPage(repo.folder, [], store).head, undefined);
  } finally {
    store.close();
  }
});
