// The browser check of the direct link that has an agent describe a pull request, with no words to give the agent: one press in
// place of "Copy", which names the session that will do it and shows no words for the agent, and the line of that run after the press. VS Code sends what the press says (App.ask, an AskView of shared/ask.ts); here the check sends it as VS Code does.
// A group of view/browser-check.mjs; alone:
//   node view/browser/ask.mjs [--pictures] [<folder for pictures>]

import { check, errors, finish, newPage, pageFile, takePicture } from './tools.mjs';

const WORDS = 'Describe pull request #35 for Apostil';

try {
  const page = await newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 2 });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`file://${pageFile}`);
  await page.waitForFunction(() => window.APOSTIL_EXAMPLE, null, { timeout: 15000 });
  /** The line under the head of the page of a pull request with no stored change: its text, its press and links, and anything in it that moves. */
  const line = () => page.evaluate(() => {
    const summary = document.getElementById('summary');
    const press = summary.querySelector('[data-ask]');
    const open = summary.querySelector('[data-ask-open]');
    const words = summary.cloneNode(true);
    words.querySelectorAll('.rpick').forEach((el) => el.remove()); // the control of the models after the press: read on its own
    return {
      text: words.textContent.replace(/ · $/, ''), control: summary.querySelector('.rpick .rp')?.textContent.trim() ?? '',
      press: press && { label: press.textContent, tip: press.title }, open: open && { text: open.textContent, tip: open.title },
      copy: !!summary.querySelector('[data-copy]'), moves: [...summary.querySelectorAll('*')].filter((el) => getComputedStyle(el).animationName !== 'none').length,
    };
  });

  /** Scrolls to the top, where the line stands, once the drawing of the conversation is done, for a picture of the line. */
  const toTop = () => page.evaluate(async () => {
    await App.drawing;
    scrollTo(0, 0);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });

  // The page of #35 as VS Code opens it, first with no VS Code (the words stay as text), then with the press that VS Code sends.
  const before = await page.evaluate(async (words) => {
    const read = APOSTIL_EXAMPLE.answers['pull:https://example.com/made-up/pull/12'];
    App.page = { ...App.page, pullOnly: { link: read.pull.url, number: 35, local: false, otherRepo: false, fetch: 'git fetch origin pull/35/head' }, files: read.pull.files, parts: [] };
    App.state.view = 'conversation';
    App.ask = null;
    await App.render();
    const plain = document.getElementById('summary').textContent;
    App.ask = { words, press: { label: 'Describe it with a new Claude Code session', tip: 'Starts a new Claude Code session that writes the description.' }, team: APOSTIL_EXAMPLE.askTeam };
    await App.render();
    return { plain, views: [...document.querySelectorAll('.bar .switch a:not([hidden])')].map((a) => a.textContent) };
  }, WORDS);
  const pressed = await line();
  await toTop(); // the conversation opens at its newest message, under the line
  await takePicture(page.locator('#summary'), '75-the-line-before-the-press.png');
  check('the page of a pull request with no stored change has one direct link in place of "Copy", named after the session that will describe it, and shows no words to give an agent; with no app that can be started it links to the pages that install one; its switch has "Conversation" first and "Diffs" second',
    before.plain === 'This pull request has no description of Apostil yet. Install Claude Code or Codex to describe it.'
      && pressed.text === 'This pull request has no description of Apostil yet. Describe it with a new Claude Code session'
      && pressed.press?.tip === 'Starts a new Claude Code session that writes the description.' && !pressed.text.includes(WORDS) && !before.plain.includes(WORDS) && !pressed.copy && !/Copy/.test(pressed.text) && before.views.join() === 'Conversation,Diffs',
    JSON.stringify({ before, pressed }));

  // The control after the press: the model of the lead at Extra (a description: the smallest model at xhigh); its menu has one model list and the efforts. A choice goes with the
  // press, and no writer: the writers are always the smallest model at xhigh (teamFrom and teamRun in shared/models.ts).
  await page.click('#summary [data-rp-open]', { timeout: 3000 }).catch(() => {});
  const menu = await page.$$eval('#summary .rmenu :is(.ph, .pi, .chip)', (rows) => rows.map((row) => `${row.textContent.trim()}${row.classList.contains('on') ? ' ✓' : ''}`).filter(Boolean));
  await page.click('#summary [data-rp-model="opus"]', { timeout: 3000 }).catch(() => {});
  await page.click('#summary [data-rp-effort="xhigh"]', { timeout: 3000 }).catch(() => {});
  await page.mouse.move(5, 5);
  await takePicture(page, '82-the-control-after-describe-with-its-menu-open.png');
  const chosen = (await line()).control;
  await page.keyboard.press('Escape');
  // A click sends the words to VS Code, which starts the run and answers with the line of the run; its link opens the session (in a terminal here).
  await page.click('#summary [data-ask]', { timeout: 3000 }).catch(() => {});
  const sent = await page.evaluate(() => window.apostilSent.filter((message) => message.type === 'askAgent'));
  await page.evaluate((words) => window.postMessage({ type: 'asked', ask: { words, line: { words: 'Description by a new Claude Code session 1a2b3c4d', state: 'working', tip: 'Session 1a2b3c4d-0000-4000-8000-00000000cafe', opens: 'terminal' } } }, '*'), WORDS);
  await page.waitForFunction(() => !!document.querySelector('#summary [data-ask-open]'), null, { timeout: 3000 }).catch(() => {});
  const after = await line();
  await toTop();
  await takePicture(page.locator('#summary'), '75-the-line-after-the-press.png');
  await page.click('#summary [data-ask-open]', { timeout: 3000 }).catch(() => {});
  const opened = await page.evaluate(() => window.apostilSent.filter((message) => message.type === 'openAskSession'));
  check('after the press the control says "Haiku 5.5 · Extra", and its menu has one model list and the efforts, as on a comment card; a click on the press sends the words once to VS Code with the model and the effort that the control shows and no writer, and the line then names the session that writes the description, its state and one link that opens it, with no words for the agent (a click asks VS Code to open it); nothing in the line moves',
    pressed.control === 'Haiku 5.5 · Extra'
      && JSON.stringify(menu) === JSON.stringify(['Model', 'Haiku 5.5 ✓', 'Sonnet 5.5', 'Opus 5.5', 'Fable 5.2', 'Effort', 'Low', 'Medium', 'High', 'Extra ✓', 'Max'])
      && chosen === 'Opus 5.5 · Extra'
      && JSON.stringify(sent) === JSON.stringify([{ type: 'askAgent', words: WORDS, team: { app: 'claude-code', lead: 'opus', effort: 'xhigh' } }])
      && after.text === 'Description by a new Claude Code session 1a2b3c4d · working · Open the session' && !after.press && after.open?.tip === 'Opens a terminal of VS Code that continues the session'
      && after.moves === 0 && JSON.stringify(opened) === JSON.stringify([{ type: 'openAskSession', words: WORDS }]),
    JSON.stringify({ control: pressed.control, menu, chosen, sent, after, opened }));

  // A press that started no run (Apostil could not get the branch of the pull request): the line says why in one sentence, with the press again.
  const why = 'Could not check out made-up/reminders for #35: couldn\'t find remote ref pull/35/head.';
  await page.evaluate(({ words, why }) => window.postMessage({ type: 'asked', ask: { words, problem: why, press: { label: 'Describe it with a new Claude Code session', tip: 'Starts a new Claude Code session that writes the description.' } } }, '*'), { words: WORDS, why });
  await page.waitForFunction(() => !document.querySelector('#summary [data-ask-open]'), null, { timeout: 3000 }).catch(() => {});
  const failed = await line();
  check('a press that started no run, because the branch of the pull request could not be checked out: the line says why in one sentence, with the press again, and nothing in it moves',
    failed.text === `${why} Describe it with a new Claude Code session` && failed.press?.label === 'Describe it with a new Claude Code session' && failed.moves === 0,
    JSON.stringify(failed));

  // The open branch with no change file: the page has its diffs (all its files in no part) and no diagram, and the same line with the press that has an agent describe the branch.
  await page.evaluate(() => {
    const { files, checks } = APOSTIL_EXAMPLE.page; // as branchPage() makes it: the changed files, all in no part
    App.page = { ...APOSTIL_EXAMPLE.page, branchOnly: true, parts: [], diagrams: [], changeDiagram: '', checks: { ...checks, filesInNoPart: files.map((file) => file.path), generated: [] } };
    App.ask = { words: 'Describe the change of this branch for Apostil', press: { label: 'Describe it with a new Claude Code session', tip: 'Starts a new Claude Code session that writes the description.' } };
    App.state.view = 'diagram';
    App.render();
  });
  await page.waitForFunction(() => App.state.view === 'diffs' && /file 1 of/.test(document.querySelector('#tabs .nav')?.textContent ?? '') && !!document.querySelector('#view .fh'), null, { timeout: 8000 }).catch(() => {});
  const branch = await page.evaluate(() => ({
    view: App.state.view, diagram: !document.querySelector('.switch a[data-view="diagram"]').hidden, files: App.page.files.length,
    order: App.order().length, shown: document.querySelectorAll('#view .fh').length, counter: document.querySelector('#tabs .nav')?.textContent ?? '',
  }));
  const branchLine = await line();
  await takePicture(page, '76-the-open-branch-with-no-change-file.png');
  check('the open branch with no change file opens at "Diffs" with every changed file and no diagram, and its line says that it has no description of Apostil yet, with the press that has an agent describe it',
    branch.view === 'diffs' && !branch.diagram && branch.order === branch.files && branch.shown > 0 && branch.counter.includes(`file 1 of ${branch.files}`)
      && branchLine.text === 'This branch has no description of Apostil yet. Describe it with a new Claude Code session' && branchLine.press?.label === 'Describe it with a new Claude Code session',
    JSON.stringify({ branch, branchLine }));

  // The branch name at the end of the line opens the menu of the branches; the arrow keys move in it, and Enter opens a branch.
  const crumbName = page.locator('#crumb b[data-branches]');
  const diffShown = () => page.evaluate(() => { const diff = document.getElementById('branchDiff'); return !diff.hidden && getComputedStyle(diff).visibility === 'visible' && diff.textContent; });
  const diffBefore = await diffShown();
  const named = await page.evaluate(() => ({ pick: !document.getElementById('branchPick').hidden, name: document.querySelector('#crumb b[data-branches]')?.textContent, branch: App.page.branch }));
  await crumbName.click();
  await page.waitForFunction(() => document.querySelectorAll('.brmenu .brow').length === 4, null, { timeout: 3000 }).catch(() => {});
  const branchMenu = await page.evaluate(() => {
    const box = document.querySelector('.brmenu')?.getBoundingClientRect();
    const name = document.querySelector('#crumb b[data-branches]').getBoundingClientRect();
    return {
      rows: [...document.querySelectorAll('.brmenu .brow')].map((row) => row.textContent), focused: document.activeElement?.dataset.branch, on: document.querySelector('.brmenu .brow.on')?.dataset.branch,
      under: !!box && Math.abs(box.top - name.bottom - 6) < 1 && box.right <= innerWidth, expanded: document.querySelector('#crumb b[data-branches]').getAttribute('aria-expanded'),
    };
  });
  await takePicture(page, '77-the-menu-of-the-branches.png');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const picked = await page.evaluate(() => ({ sent: window.apostilSent.at(-1), open: !!document.querySelector('.brmenu') }));
  const diffAfter = await diffShown();
  const firstRow = /checked out.*described.*\+[\d,]+ −[\d,]+ · [\d,]+ files · now$/.test(branchMenu.rows[1] ?? '');
  check('under the branch name a line says that it is a branch, with its counts against its base, and it stays while the menu is open',
    /^⎇ Branch · \+[\d,]+ −[\d,]+ · [\d,]+ files against its base$/.test(diffBefore || '') && diffAfter === diffBefore,
    JSON.stringify({ diffBefore, diffAfter }));
  check('the branch name at the end of the line opens the menu of the branches under it: first main, which opens Home, then each branch, with the open branch checked and focused, and its counts; Down and Enter open the next branch and close the menu',
    !named.pick && named.name === named.branch && branchMenu.rows.length === 4 && branchMenu.rows[0] === 'mainbaseOpens Home: the map of the repo' && firstRow && branchMenu.focused === branchMenu.on && branchMenu.under && branchMenu.expanded === 'true'
      && picked.sent?.type === 'openBranch' && picked.sent.branch === 'made-up/follow-up' && !picked.open,
    JSON.stringify({ named, branchMenu, picked }));

  // Escape closes the menu and gives the focus back to the branch name.
  await crumbName.click();
  await page.waitForSelector('.brmenu .brow', { timeout: 3000 }).catch(() => {});
  await page.keyboard.press('Escape');
  const closed = await page.evaluate(() => ({ open: !!document.querySelector('.brmenu'), focus: document.activeElement?.matches('#crumb b[data-branches]') }));
  check('Escape closes the menu of the branches and gives the focus back to the branch name', !closed.open && closed.focus, JSON.stringify(closed));

  // Another branch, read from its commits: the line says how to describe it. A change has the branch name after the line, with the same branchMenu.
  const other = await page.evaluate(async () => {
    App.page = { ...App.page, branch: 'made-up/night-jobs', head: 'abc1234' };
    await App.render();
    const otherLine = document.getElementById('summary').textContent;
    App.page = APOSTIL_EXAMPLE.page;
    App.state.view = 'diagram';
    await App.render();
    const pick = document.getElementById('branchPick');
    return { otherLine, pick: !pick.hidden && pick.textContent, diff: !document.getElementById('branchDiff').hidden, onCrumb: !!document.querySelector('#crumb [data-branches]') };
  });
  check('another branch, read from its commits, says to check it out to describe it, and a change has its branch name after the line, which opens the same menu',
    other.otherLine === 'This branch is read from its commits. Check it out to have an agent describe it.' && other.pick === `⎇ ${await page.evaluate(() => APOSTIL_EXAMPLE.page.branch)}` && !other.onCrumb && !other.diff,
    JSON.stringify(other));

  // main, the first row of the menu, opens Home.
  await page.click('#branchPick');
  await page.waitForSelector('.brmenu [data-home]', { timeout: 3000 }).catch(() => {});
  await Promise.all([page.waitForURL(/home\.html/, { timeout: 5000 }).catch(() => {}), page.click('.brmenu [data-home]').catch(() => {})]);
  check('main, the first row of the menu of the branches, opens Home', /home\.html/.test(page.url()), page.url());
  await page.close();
} catch (error) {
  check('the check ran to its end', false, error.stack);
}
await finish();
