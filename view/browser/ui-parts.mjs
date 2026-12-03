// The browser check of the UI parts: each kind of LOOK_KINDS (shared/look.ts) has one entry here, which shows one of it in a page of view/media,
// or says why no page draws it. The check fails when a kind has no entry, when an entry names no kind, or when its part is not drawn.
// With --pictures it takes a picture of each part into <folder>/ui-parts/, with parts.json; view/save-ui-parts.mjs makes the diagram from them.
// A group of view/browser-check.mjs; alone:
//   node view/browser/ui-parts.mjs [--pictures] [<folder for pictures>]

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, errors, finish, openPage, own, PICTURES, shots } from './tools.mjs';

const { LOOK_KINDS, LOOK_PARTS } = own('../out/shared/look.js');

const PROCESS = '?diagram=process:answer-request';
const PANELS = '?path=src/library/lending/';
const FILE = '?file=src/library/lending/hold_service.py';
const PART = `?go=${encodeURIComponent(JSON.stringify({ level: 'part', part: 'hold-service', diagram: 'offer-flow' }))}`;
const DIFFS = `?go=${encodeURIComponent(JSON.stringify({ view: 'diffs' }))}`;
const LIST = [380, 800];

/** A clear box #crop over [left, top, width, height] that `where` works out in the page: the picture of #crop is that region. */
const crop = (where, arg) => async (page) => {
  const region = await page.evaluate(where, arg);
  await page.evaluate(([left, top, width, height]) => {
    document.getElementById('crop')?.remove();
    const box = document.createElement('div');
    box.id = 'crop';
    Object.assign(box.style, { position: 'fixed', pointerEvents: 'none', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    document.body.append(box);
  }, region);
};
/** #crop over the match number `index` of `selector`, `pad` pixels wider on each side. */
const around = (selector, pad = 0, index = 0) => crop(([selector, pad, index]) => {
  const box = document.querySelectorAll(selector)[index].getBoundingClientRect();
  return [box.left - pad, box.top - pad, box.width + 2 * pad, box.height + 2 * pad];
}, [selector, pad, index]);
/** #crop from the top left of `from` to the bottom right of `to`, or of `size` from the top left of `from`. */
const between = (from, to, size) => crop(([from, to, size]) => {
  const a = document.querySelector(from).getBoundingClientRect();
  const b = document.querySelector(to).getBoundingClientRect();
  return [a.left, a.top, ...(size ?? [Math.max(a.right, b.right) - a.left, b.bottom - a.top])];
}, [from, to, size]);
/** A line of the width of the page takes the width of its words. */
const snug = (selector) => (page) => page.evaluate((one) => { document.querySelector(one).style.width = 'fit-content'; }, selector);
const settle = (page) => page.evaluate(async () => { await App.drawing; await new Promise((done) => setTimeout(done, 600)); });
const reveal = async (page) => { await page.evaluate(() => Code.reveal([208, 208])); await settle(page); };
const commentList = async (page) => { await page.click('[data-comments]'); await page.waitForSelector('.cml'); await settle(page); };
const conversation = async (page) => { await page.click('[data-view="conversation"]'); await page.waitForSelector('.conv .msg'); await page.waitForTimeout(500); };
const classic = async (page) => { await conversation(page); await page.click('[data-mode="classic"]'); await page.waitForSelector('.conv .gbox'); await page.waitForTimeout(500); };
const after = (...steps) => async (page) => { for (const step of steps) await step(page); };

const M = 'view/media';
/** Each kind: the page (`file` and `query`), the size of the window, the steps to the state (`prep`), the part (`at`) and the code that draws it. */
const PARTS = {
  'node': { file: 'home.html', at: '#view g.node[id*="flowchart-desk-"]', code: `${M}/diagram-stage.js` },
  'step': { file: 'home.html', query: PROCESS, at: '#view g.node[id*="flowchart-s12-"]', code: `${M}/process-drawing.js` },
  'call': { file: 'home.html', query: PROCESS, at: '#view g.node[id*="flowchart-o0-"]', code: `${M}/process-drawing.js` },
  'arrow': {
    file: 'home.html', code: `${M}/diagram-stage.js`, at: '#crop',
    prep: crop(() => {
      const line = document.querySelector('#view #L_web_routes_0').getBoundingClientRect();
      const words = document.querySelector('#view g.edgeLabel').getBoundingClientRect();
      const left = Math.min(line.left, words.left) - 12, top = Math.min(line.top, words.top) - 12;
      return [left, top, Math.max(line.right, words.right) + 12 - left, Math.max(line.bottom, words.bottom) + 12 - top];
    }),
  },
  'trail-step': { file: 'home.html', query: PROCESS, at: '#crumb', code: `${M}/trail.js` },
  'header': { file: 'home.html', query: '?look=home', prep: snug('#summary'), at: '#summary', code: `${M}/home.js` },
  'frame': { file: 'home.html', query: '?look=home', at: '#view', code: `${M}/home.js` },
  'area-box': { file: 'home.html', query: '?diagram=lib-lending', at: '#view g.cluster', code: `${M}/diagram-stage.js` },
  'comment-box': {
    file: 'home.html', query: '?look=home', at: '.cbox.card', code: `${M}/remarks.js`,
    prep: async (page) => {
      await page.keyboard.press('Meta+Shift+Period');
      const spot = await page.$eval('#view g.node[id*="flowchart-lending-"]', (el) => { const box = el.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; });
      await page.mouse.move(spot.x - 3, spot.y - 3);
      await page.mouse.move(spot.x, spot.y, { steps: 2 });
      await page.mouse.click(spot.x, spot.y);
      await page.waitForSelector('.cbox [data-field="new"]', { timeout: 3000 });
    },
  },
  'file-box': { file: 'home.html', query: PROCESS, at: '#view g.cluster[id="f0"]', code: `${M}/process-drawing.js` },
  'step-count': { file: 'home.html', query: PROCESS, at: '#view g.node i.ns', code: `${M}/process-drawing.js` },
  'process-drawing': { file: 'home.html', query: PROCESS, at: '#view', code: `${M}/process-drawing.js` },
  'count-line': { file: 'home.html', query: PANELS, prep: snug('#summary'), at: '#summary', code: `${M}/home.js` },
  'panel': { file: 'home.html', query: PANELS, at: '.pnl[data-panel="1"]', code: `${M}/home.js` },
  'panel-node': { file: 'home.html', query: PANELS, at: '.pnl[data-panel="1"] .pd g.node.lit', code: `${M}/home.js` },
  'panel-title': { file: 'home.html', query: PANELS, at: '.pnl[data-panel="1"] .pl .t', code: `${M}/home.js` },
  'panel-level': { file: 'home.html', query: PANELS, prep: snug('.pnl[data-panel="1"] .pl .fr'), at: '.pnl[data-panel="1"] .pl .fr', code: `${M}/home.js` },
  'panel-in': { file: 'home.html', query: PANELS, prep: snug('.pnl[data-panel="1"] .pl .in'), at: '.pnl[data-panel="1"] .pl .in', code: `${M}/home.js` },

  'note': { file: 'page.html', query: FILE, prep: reveal, at: '.cv .mc:has-text("Pass over a member who left")', code: `${M}/code-notes.js` },
  'change-card': { file: 'page.html', prep: between('.sec[data-section="change"] .sh', '.sec[data-section="change"] .alters'), at: '#crop', code: `${M}/diagram-stage.js` },
  'part': { file: 'page.html', at: '.sec[data-section="change"] g.node:has-text("Hold service")', code: `${M}/diagram-stage.js` },
  'no-part': { file: 'page.html', at: '.sec[data-section="change"] g.node.nopart', code: `${M}/diagram-stage.js` },
  'part-link': { file: 'page.html', prep: around('.sec[data-section="change"] path.flowchart-link', 6, 3), at: '#crop', code: `${M}/diagram-stage.js` },
  'comment-mark': { file: 'page.html', prep: around('.sec[data-section="change"] .cb.waiting', 4), at: '#crop', code: `${M}/remarks.js` },
  'diff-file': { file: 'page.html', query: DIFFS, at: '.dfile', code: `${M}/code-notes.js` },
  'comments-window': { file: 'page.html', prep: commentList, at: '.cml', code: `${M}/remarks.js` },
  'thread': {
    file: 'page.html', at: '.cbox.card', code: `${M}/remarks.js`,
    prep: async (page) => { await page.click('.sec[data-section="change"] .cb.waiting'); await page.waitForSelector('.cbox.card'); await settle(page); },
  },
  'open-point': { file: 'page.html', prep: after(commentList, (page) => page.click('.cml [data-show-points]'), settle), at: '.cml .cmr.point', code: `${M}/remarks.js` },
  'change-view': { file: 'page.html', at: '.bar .switch', code: `${M}/page.js` },
  'part-diagram': { file: 'page.html', query: PART, prep: between('#tabs a[data-diagram]:nth-of-type(1)', '#tabs a[data-diagram]:nth-of-type(2)'), at: '#crop', code: `${M}/page.js` },
  'part-step': { file: 'page.html', query: PART, at: 'g.node[id^="flowchart-start"]', code: `${M}/diagram-stage.js` },
  'function-line': { file: 'page.html', query: FILE, prep: reveal, at: '.cv .mc .fn', code: `${M}/code-notes.js` },
  'note-line': {
    file: 'page.html', query: FILE, at: '#crop', code: `${M}/code-notes.js`,
    prep: after(reveal, crop(() => {
      const line = document.querySelector('.cv svg.links path.add').getBoundingClientRect();
      const card = document.querySelector('.cv .mc').getBoundingClientRect();
      const top = Math.min(line.top, card.top) - 8;
      return [line.left - 60, top, card.right - line.left + 68, Math.max(line.bottom, card.bottom) - top + 8];
    })),
  },
  'note-order': {
    file: 'page.html', query: FILE, at: '#crop', code: `${M}/code-notes.js`,
    prep: after(reveal, crop(() => {
      const [a, b] = [...document.querySelectorAll('.cv .mc')].slice(0, 2).map((el) => el.getBoundingClientRect());
      return [a.left, a.bottom - 36, a.width, b.top - a.bottom + 72];
    })),
  },
  'notes-column': {
    file: 'page.html', query: FILE, at: '#crop', code: `${M}/code-notes.js`,
    prep: after(reveal, crop(() => { const notes = document.querySelector('.cv .notes').getBoundingClientRect(); return [notes.left, 30, notes.width, 560]; })),
  },
  'code-map': { file: 'page.html', query: FILE, prep: between('.cv .cmap canvas', '.cv .cmap canvas', [120, 300]), at: '#crop', code: `${M}/code-map.js` },
  'margin': {
    file: 'page.html', query: '?file=src/library/lending/requests.py&look=change', at: '#crop', code: `${M}/marks.js`,
    prep: after(
      (page) => page.evaluate(() => App.showCode('src/library/lending/requests.py', [46, 46])), settle,
      between('.cn .code .l[data-line="46"]', '.cn .code .l[data-line="46"]', [460, 150]),
    ),
  },

  'home-row': { file: 'list.html', size: LIST, at: '.home', code: `${M}/list.js` },
  'list-search': { file: 'list.html', size: LIST, prep: (page) => page.click('.cl .seek'), at: '.find', code: `${M}/list.js` },
  'session-head': { file: 'list.html', size: LIST, at: '.grp .head', code: `${M}/list.js` },
  'change-row': { file: 'list.html', size: LIST, at: '.row', code: `${M}/list.js` },
  'row-state': { file: 'list.html', size: LIST, at: '.row .top .state', code: `${M}/list.js` },
  'row-facts': { file: 'list.html', size: LIST, at: '.row .mt', code: `${M}/list.js` },
  'pull-line': { file: 'list.html', size: LIST, at: '.pr', code: `${M}/list.js` },
  'avatars': { file: 'list.html', size: LIST, at: '.pr .av', code: `${M}/list.js` },
  'more-pulls': { file: 'list.html', size: LIST, at: '.more', code: `${M}/list.js` },

  'status-strip': { file: 'page.html', prep: conversation, at: '#status .status', code: `${M}/conversation.js` },
  'reviewers': { file: 'page.html', prep: conversation, at: '#status .rvs', code: `${M}/tools.js` },
  'check': { file: 'page.html', prep: after(conversation, (page) => page.click('#status [data-checks]'), (page) => page.waitForTimeout(500)), at: '#status .checks-panel .ck', code: `${M}/conversation.js` },
  'pull-facts': { file: 'page.html', prep: conversation, at: '.conv .meta', code: `${M}/conversation.js` },
  'label': { file: 'page.html', prep: conversation, at: '.conv .lbl', code: `${M}/conversation.js` },
  'description': { file: 'page.html', prep: conversation, at: 'section.about', code: `${M}/conversation.js` },
  'side-section': { file: 'page.html', prep: classic, at: '.cside section', code: `${M}/conversation.js` },
  'conversation-look': { file: 'page.html', prep: conversation, at: '.cwin .head', code: `${M}/conversation.js` },
  'message': { file: 'page.html', prep: conversation, at: '.conv .msg', code: `${M}/conversation.js` },
  'event': { file: 'page.html', prep: conversation, at: '.conv .commits', code: `${M}/conversation.js` },
  'fold': { file: 'page.html', prep: conversation, at: '.conv a.fold', code: `${M}/conversation.js` },
  'day-line': { file: 'page.html', prep: conversation, at: '.conv .dayline', code: `${M}/conversation.js` },
  'reaction': { file: 'page.html', prep: conversation, at: '.conv .react', code: `${M}/conversation.js` },
  'classic-box': { file: 'page.html', prep: classic, at: '.conv .gbox:has(.marks):not(:has(.mmd)):not(:has(.cutline))', code: `${M}/conversation.js` },

  'tree-folder': { none: 'VS Code draws the tree "Files" (a TreeView)', code: 'view/files-tree.ts' },
  'tree-file': { none: 'VS Code draws the tree "Files" (a TreeView)', code: 'view/files-tree.ts' },
  'graphs-icon': { none: 'VS Code draws the icon of a row of the tree "Files"', code: 'view/files-tree.ts' },
  'symbol-search': { none: 'VS Code draws the search with #', code: 'view/look-in-vscode.ts' },
  'menu-entry': { none: 'VS Code draws its menus from package.json', code: 'package.json' },
  'key': { none: 'VS Code holds the keys of package.json', code: 'package.json' },
  'first-page': { none: 'VS Code opens the first page when a window starts', code: 'view/look-in-vscode.ts' },
  'look-list': { none: 'VS Code draws the list "Look" (a TreeView)', code: 'view/look-in-vscode.ts' },
};

const media = fileURLToPath(new URL('../media/', import.meta.url));
const folder = path.join(shots, 'ui-parts');
if (PICTURES) mkdirSync(folder, { recursive: true });

/** Shows one part: its page, its state and its first visible match; with --pictures, its picture. Returns its size in CSS pixels, or the fault. */
async function show(kind, part) {
  const [width, height] = part.size ?? [1400, 900];
  const page = await openPage({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  page.on('pageerror', (error) => errors.push(`${kind}: ${error.message}`));
  try {
    await page.goto(`file://${media}${part.file}${part.query ?? ''}`);
    await page.waitForFunction(() => window.APOSTIL_EXAMPLE, null, { timeout: 15000 });
    await page.waitForTimeout(1500);
    await part.prep?.(page);
    await page.waitForTimeout(600);
    const found = page.locator(part.at).filter({ visible: true }).first();
    await found.waitFor({ state: 'visible', timeout: 4000 });
    await found.scrollIntoViewIfNeeded();
    if (PICTURES) await found.screenshot({ path: path.join(folder, `${kind}.png`), animations: 'disabled' });
    const box = await found.boundingBox();
    return { size: [Math.round(box.width), Math.round(box.height)] };
  } catch (error) {
    return { fault: error.message.split('\n')[0] };
  } finally {
    await page.close();
  }
}

try {
  const missing = LOOK_KINDS.filter((kind) => !PARTS[kind]);
  const unknown = Object.keys(PARTS).filter((kind) => !LOOK_KINDS.includes(kind));
  check('every look kind has an entry of the UI parts', missing.length === 0, missing.join(', '));
  check('every entry of the UI parts is a look kind', unknown.length === 0, unknown.join(', '));

  const shown = Object.entries(PARTS).filter(([, part]) => !part.none);
  const sizes = {};
  for (let at = 0; at < shown.length; at += 6) {
    const batch = shown.slice(at, at + 6);
    const answers = await Promise.all(batch.map(([kind, part]) => show(kind, part)));
    batch.forEach(([kind], index) => { sizes[kind] = answers[index]; });
  }
  const faults = Object.entries(sizes).filter(([, answer]) => answer.fault);
  check(`${shown.length} UI parts are drawn in the pages`, faults.length === 0, faults.map(([kind, answer]) => `${kind}: ${answer.fault}`).join(' | '));

  if (PICTURES) {
    const parts = Object.fromEntries(LOOK_KINDS.filter((kind) => PARTS[kind]).map((kind) => {
      const { none, code } = PARTS[kind];
      const { area, name } = LOOK_PARTS.components[kind];
      return [kind, { area, name: name ?? kind, code, ...(none ? { none } : { size: sizes[kind].size }) }];
    }));
    writeFileSync(path.join(folder, 'parts.json'), JSON.stringify(parts, null, 1));
  }
} catch (error) {
  check('the UI parts check runs', false, error.message);
}

await finish();
