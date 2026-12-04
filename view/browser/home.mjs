// The browser check of Home, the graphs of a path, the processes, the line at the top and comments on the map. A group of view/browser-check.mjs,
// which runs every group at the same time; alone:
//   node view/browser/home.mjs [--pictures] [<folder for pictures>]

import { fileURLToPath } from 'node:url';
import { check, errors, finish, listFile, newPage, pageFile, takePicture } from './tools.mjs';

try {
  // Home and the graphs of a path, as files, with the made-up map of view/example-map.json.
  const homeFile = fileURLToPath(new URL('../media/home.html', import.meta.url));
  const home = await newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
  home.on('pageerror', (error) => errors.push(error.message));
  home.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const homeDrawn = () => home.waitForFunction(() => (window.apostilRendered ?? 0) >= 1, null, { timeout: 15000 }); // the first drawing of a page just loaded
  const homeAt = async (query) => { await home.goto(`file://${homeFile}${query}`); await homeDrawn(); };
  const homeSettled = () => home.evaluate(() => Home.drawing); // the drawing that a click or a key asked for
  const panelsDrawn = () => home.waitForFunction(() => document.querySelectorAll('.pnl .pd[data-lit]').length === Home.data.panels.length, null, { timeout: 15000 });
  const crumbOf = () => home.textContent('#crumb');
  const nodeOf = (key) => `#view g.node[id*="flowchart-${key}-"]`;
  /** The way into a node where cards show: a click on its card, or on the one row of its card of files (a folder, or a file at its line). */
  const into = async (key) => {
    const card = `#cards .ovc[data-node="${key}"]`;
    const rows = await home.locator(`${card} .ovf a`).count();
    await (rows === 1 ? home.click(`${card} .ovf a`) : home.click(card));
  };
  const sentCount = () => home.evaluate(() => window.apostilSent.length);
  /** The messages sent since `count` that lead somewhere: a step of the path, the tree "Files", a file. */
  const ledSince = (count) => home.evaluate((from) => window.apostilSent.slice(from).map((one) => one.type).filter((type) => /^(walk|showInTree|openFile)$/.test(type)), count);
  /** The diagram alone (full screen) or the overview with its cards, for the next page that opens. */
  const alone = (on) => home.evaluate((on) => (on ? localStorage.setItem('apostil.diagramFull', '1') : localStorage.removeItem('apostil.diagramFull')), on);
  /** The pointer leaves for a corner, and the hover window closes. */
  const away = async () => { await home.mouse.move(2, 2); await home.waitForSelector('.win', { state: 'detached', timeout: 3000 }); };
  /** The hover window of a node: its title, its sub title, its rows and the note of a step. */
  const windowOf = async (key) => {
    await away();
    await home.hover(nodeOf(key));
    return home.waitForSelector('.win', { timeout: 3000 }).then(() => home.evaluate(() => ({
      title: document.querySelector('.win .tb b').textContent, sub: document.querySelector('.win .tb .sub').textContent,
      rows: [...document.querySelectorAll('.win .rows a')].map((row) => row.textContent), first: document.querySelector('.win .rows a .c')?.textContent,
      text: document.querySelector('.win .stepnote')?.textContent ?? '',
    })), () => ({}));
  };

  // The top map, the window of an area, and the counts of a large repo with a comma.
  await homeAt('');
  const top = await home.evaluate(() => ({
    nodes: document.querySelectorAll('#view g.node.go').length, dots: document.querySelectorAll('#view g.node circle').length,
    surface: document.getElementById('view').classList.contains('surface'),
    names: [...document.querySelectorAll('#view g.node.go')].map((g) => g.textContent.trim()).filter(Boolean).length, crumb: document.getElementById('crumb').textContent,
    // The tag of each area: under the lower-left corner of its node, inside the drawing.
    tags: Object.fromEntries([...document.querySelectorAll('#view .ptag')].map((tag) => [tag.dataset.node, tag.textContent])),
    under: [...document.querySelectorAll('#view .ptag')].filter((tag) => {
      const [node, own, svg] = [document.querySelector(`#view g.node[id*="flowchart-${tag.dataset.node}-"] > :first-child`), tag, document.querySelector('#view svg')].map((el) => el.getBoundingClientRect());
      return own.top >= node.bottom - 1 && own.top < node.bottom + 20 && own.left > node.left && own.left < node.left + 30 && own.bottom <= svg.bottom && own.left >= svg.left;
    }).length,
  }));
  await takePicture(home, '30-home-with-a-map.png');
  // A diagram is never drawn larger than its own size, however much room the frame has; it sits in the middle, and a wider one in a narrow frame shrinks.
  const sizeOfMap = () => home.evaluate(() => {
    const [svg, frame] = [document.querySelector('#view svg'), document.getElementById('view')].map((el) => el.getBoundingClientRect());
    const box = [...document.querySelectorAll('#view g.node')].reduce((all, g) => { const r = g.getBoundingClientRect(); return { left: Math.min(all.left, r.left), right: Math.max(all.right, r.right) }; }, { left: Infinity, right: -Infinity });
    return { scale: svg.width / Number(document.querySelector('#view svg').getAttribute('viewBox').split(' ')[2]), font: parseFloat(getComputedStyle(document.querySelector('#view g.node .nodeLabel')).fontSize), gap: Math.abs(box.left - frame.left - (frame.right - box.right)), frame: frame.width };
  });
  const roomy = await sizeOfMap();
  check('a map in a frame wider than itself keeps the size of its own words and stands in the middle', roomy.scale > 0.98 && roomy.scale <= 1.001 && roomy.font <= 13 && roomy.gap < 20, JSON.stringify(roomy));
  await home.setViewportSize({ width: 900, height: 900 });
  const narrow = await sizeOfMap();
  await home.setViewportSize({ width: 1400, height: 900 });
  check('a map wider than its frame still shrinks to fit', narrow.scale < 0.9, JSON.stringify(narrow));
  // The window of a node, alone: where its card shows it has none.
  await alone(true);
  await homeAt('');
  const nodeWin = await windowOf('lending');
  const grows = await home.$eval(`${nodeOf('lending')} > :first-child`, (el) => getComputedStyle(el).scale);
  const iconsStay = await home.$eval(`${nodeOf('lending')} > .mk-holder`, (el) => getComputedStyle(el).scale).catch(() => 'no icons'); // grown, they would shake under a resting pointer
  // The same node, with the counts of a large repo.
  await away();
  const bigDraw = (files, paths) => home.evaluate(async ([files, paths]) => {
    const node = diagramOf(Home.at || Home.data.map.top).nodes.lending;
    const before = [node.files, node.paths[0].files];
    [node.files, node.paths[0].files] = [files, paths];
    await Home.render();
    return before;
  }, [files, paths]);
  const smallCounts = await bigDraw(2339, 5132);
  const bigWin = await windowOf('lending');
  await away();
  await bigDraw(...smallCounts);
  await alone(false);
  await homeAt('');
  // A click on a name of a tag: a folder shows in the tree "Files"; "+1 file" shows its file there and opens it beside Home. Home stays where it is.
  const tagClicks = async (index) => {
    const from = await home.evaluate(() => window.apostilSent.length);
    await home.locator('#view .ptag[data-node="writing"] .pl').nth(index).click();
    return home.evaluate((from) => window.apostilSent.slice(from).filter((one) => /^(walk|showInTree|openFile)$/.test(one.type)).map((one) => `${one.type}:${one.paths ?? one.path}${one.beside ? ' beside' : ''}`).join(' | '), from);
  };
  const tagFrom = await home.evaluate(() => Home.at);
  const tagLed = [await tagClicks(0), await tagClicks(1)];
  const tagStayed = await home.evaluate(() => Home.at);
  check('a click on a name under a node shows that folder in the tree "Files"; on "+1 file" it shows the file there and opens it beside Home; Home stays where it is',
    tagLed[0] === 'showInTree:docs/' && tagLed[1] === 'showInTree:README.md | openFile:README.md beside' && tagStayed === tagFrom, JSON.stringify({ tagLed, tagFrom, tagStayed }));
  check('Home draws the top map as one surface: 8 named areas, no dot on any node, the line "Home" alone; an area grows a little under the pointer (the icons at its corner stay where they are) and alone opens a window with its folders and files, the count of files and the counts of the change that touches it; a large repo has commas in its counts',
    top.nodes === 8 && top.names === 8 && top.dots === 0 && top.surface && top.crumb === 'Home' && grows === '1.03' && iconsStay === 'none'
      && nodeWin.title === 'Lending' && nodeWin.sub === '9 files · 1 change' && nodeWin.rows?.[0] === 'src/library/lending/+593 −83 · 9 files' && /^book-holds/.test(nodeWin.rows?.[1] ?? '')
      && bigWin.sub === '2,339 files · 1 change' && bigWin.first === '+593 −83 · 5,132 files', JSON.stringify({ top, grows, iconsStay, nodeWin, bigWin }));

  check('under each area of the map stands a quiet tag of its folders and files, at its lower-left corner and inside the drawing: a folder by its last name, with the name above it when two folders would read the same; a few files after the folders as "+2 files"; at most two, then "+N"',
    Object.keys(top.tags).length === 8 && top.under === 8 && top.tags.web === 'web/' && top.tags.routes === 'library/web/' && top.tags.jobs === 'jobs/ +2 files' && top.tags.data === 'db/ · scripts/',
    JSON.stringify({ tags: top.tags, under: top.under }));

  // A long path under a node is cut to its node, and a long title of a group stands on one line inside its box, clear of the nodes.
  const wideTags = () => home.evaluate(() => [...document.querySelectorAll('#view .ptag')].filter((tag) => {
    const node = document.querySelector(`#view g.node[id*="flowchart-${tag.dataset.node}-"] > :first-child`).getBoundingClientRect();
    const own = tag.getBoundingClientRect();
    const group = tag.closest('svg').querySelector('g.cluster:has(rect)') && [...tag.closest('svg').querySelectorAll('g.cluster > rect')].map((rect) => rect.getBoundingClientRect())
      .find((rect) => rect.left <= node.left && rect.right >= node.right && rect.top <= node.top && rect.bottom >= node.bottom);
    return own.right > node.right + 30 || (group && own.right > group.right);
  }).map((tag) => tag.dataset.node));
  const longPaths = ['tests/', 'long-experiment-folder-with-a-very-long-name-for-runs/results/', 'long-experiment-folder-with-a-very-long-name-for-runs/iterations/', 'other-experiments/results/'];
  await home.evaluate(async (paths) => {
    const node = diagramOf(Home.at || Home.data.map.top).nodes.checks;
    node.tag = [{ text: 'tests/', paths: [paths[0]] }, { text: ' · ' }, { text: paths[1], paths: [paths[1]] }, { text: ' ' }, { text: '+2', paths: paths.slice(2) }];
    await Home.render();
  }, longPaths);
  const topWide = await wideTags();
  const topLong = await home.evaluate(() => ({ text: [...document.querySelectorAll('#view .ptag[data-node="checks"] > tspan')].map((span) => span.textContent).join(''), tip: document.querySelector('#view .ptag[data-node="checks"] title')?.textContent }));
  await homeAt('?diagram=lib-lending');
  const groups = await home.evaluate(async () => {
    const probe = Object.assign(document.body.appendChild(document.createElement('div')), { id: 'probe', style: 'position:fixed;left:0;top:0;width:900px;background:#fff;z-index:9' });
    await drawMermaid(probe, 'flowchart TB\n  subgraph a["long-project-folder/common/some_long_module_name_for_the_hold_harness_tests.py"]\n    one["First node"] --> two["Second node"]\n  end\n  subgraph c["some-folder/with-a-sub-folder/"]\n    four["Fourth node"]\n  end\n  subgraph b["Used from other areas: the holds, their models and the services that mail the members about them"]\n    three["Third node"]\n  end\n  two ~~~ three');
    return [...probe.querySelectorAll('g.cluster')].map((group) => {
      const [box, label] = [group.querySelector(':scope > rect').getBoundingClientRect(), group.querySelector('.cluster-label p').getBoundingClientRect()];
      const nodes = [...probe.querySelectorAll('g.node > :first-child')].map((el) => el.getBoundingClientRect());
      return {
        pointer: getComputedStyle(group.querySelector('.cluster-label')).cursor, text: group.querySelector('.cluster-label p').textContent, cut: group.querySelector('.cluster-label p').scrollWidth > group.querySelector('.cluster-label p').clientWidth, tip: group.querySelector('.cluster-label title')?.textContent, inside: label.left >= box.left && label.right <= box.right,
        covered: nodes.filter((node) => node.left < label.right && node.right > label.left && node.top < label.bottom && node.bottom > label.top).length,
      };
    });
  });
  await takePicture(home.locator('#probe'), '31-group-title.png');
  const titleClick = async (index) => {
    const from = await sentCount();
    await home.locator('#probe g.cluster-label').nth(index).click();
    return home.evaluate((from) => window.apostilSent.slice(from).filter((one) => /^(showInTree|openFile)$/.test(one.type)).map((one) => `${one.type}:${one.paths ?? one.path}`).join(' | '), from);
  };
  const titleLed = [await titleClick(1), await titleClick(2)];
  check('a click on the title of a group that is a file shows the file in the tree "Files" and opens it beside Home, with a pointer cursor; on a folder it shows the folder in the tree; a title that is a sentence leads nowhere',
    titleLed[0] === 'showInTree:long-project-folder/common/some_long_module_name_for_the_hold_harness_tests.py | openFile:long-project-folder/common/some_long_module_name_for_the_hold_harness_tests.py'
      && titleLed[1] === 'showInTree:some-folder/with-a-sub-folder/' && groups[0].pointer === 'auto' && groups[1].pointer === 'pointer', JSON.stringify({ titleLed, groups }));
  await home.evaluate(() => document.getElementById('probe').remove());
  const lowWide = await wideTags();
  check('a long path under a node is never wider than its node, nor than its group: each name shows its last part after "…/", the whole line is a tooltip, and the counts stay',
    topWide.length === 0 && lowWide.length === 0 && /^(tes|tests\/)[^ ]* \+\d+$/.test(topLong.text) && /tests\/.*long-experiment-folder.*other-experiments\/results\//.test(topLong.tip ?? ''), JSON.stringify({ topWide, lowWide, topLong }));
  check('the title of a group stands on one line in its box and no node covers it: a long path shows its file name after "…/", a long sentence is cut with "…"; the whole title is the tooltip',
    groups.length === 3 && groups.every((group) => group.inside && group.covered === 0 && group.tip) && groups.some((group) => group.text.startsWith('…/some_long_module') && groups.some((one) => one.cut)), JSON.stringify(groups));
  await homeAt('');

  // The key of a drawn process: a quiet row for each kind of box it shows, top left in its frame; a written diagram has none.
  const keyOf = async (query) => { await homeAt(query); return home.evaluate(() => [...document.querySelectorAll('#view > .pd-key > span')].map((row) => row.textContent)); };
  const keys = { step: await keyOf('?diagram=process:answer-request/2'), process: await keyOf('?diagram=process:answer-request'), map: await keyOf('?diagram=lib-lending') };
  await homeAt('');
  check('a drawn process has a quiet key in the top left corner of its frame, with a row only for what it shows: a step here, a step it calls elsewhere, outside the repo, the order of the calls; a written diagram has none',
    keys.step.join('|') === 'a step here|a step it calls elsewhere|outside the repo' && keys.process.join('|') === 'a step here|outside the repo|1 2 3the order of the calls' && keys.map.length === 0, JSON.stringify(keys));

  // A click on a node goes down and "Home" goes up; a node with no diagram under it asks for its folder in the tree "Files" and never opens the graphs
  // of the folder; the window of a node of an area lists its files, and a click on a file asks VS Code to open it.
  await into('lending');
  await homeSettled();
  const downCrumb = await crumbOf();
  const downNodes = await home.$$eval('#view g.node.go', (all) => all.length);
  await home.click('#crumb a[data-trail="0"]');
  await homeSettled();
  const upCrumb = await crumbOf();
  let sentBefore = await sentCount();
  await into('desk');
  const toTree = await home.evaluate(() => window.apostilSent.at(-1));
  const deskLed = await ledSince(sentBefore);
  const stillHome = await home.evaluate(() => Home.data.kind === 'home' && !/path=/.test(location.search) && document.getElementById('crumb').textContent === 'Home');
  await alone(true);
  await homeAt('?diagram=lib-lending');
  await home.hover(nodeOf('queue'));
  const areaWin = await home.waitForSelector('.win', { timeout: 3000 }).then(() => home.evaluate(() => ({
    title: document.querySelector('.win .tb b').textContent, group: document.querySelector('.win .rows .gp').textContent,
    files: [...document.querySelectorAll('.win .rows a[data-open]')].map((row) => row.dataset.open), folders: document.querySelectorAll('.win .rows a[data-tree]').length,
  })), () => ({}));
  await home.click('.win .rows a[data-open="src/library/lending/queue.py"]');
  const openFile = await home.evaluate(() => window.apostilSent.at(-1));
  const stayed = await home.evaluate(() => Home.data.kind === 'home' && Home.at);
  await alone(false);
  check('the card of a node goes one level down ("Home › that diagram") and "Home" goes back up; a node with no diagram under it stays on the map and its card asks for its folder in the tree "Files", never the graphs of the folder; alone, the window of a node of an area lists its files, and a click on one asks VS Code to open it',
    downCrumb === 'Home›Lending: holds, requests and mails' && downNodes === 7 && upCrumb === 'Home'
      && stillHome && deskLed.join() === 'showInTree' && toTree?.type === 'showInTree' && toTree.paths.join() === 'src/library/desk/' && toTree.open === true
      && areaWin.title === 'Queue and notices' && areaWin.group === 'Folders and files' && areaWin.files?.join() === 'src/library/lending/notices.py,src/library/lending/queue.py' && areaWin.folders === 0
      && openFile?.type === 'openFile' && openFile.path === 'src/library/lending/queue.py' && stayed === 'lib-lending', JSON.stringify({ downCrumb, downNodes, upCrumb, stillHome, deskLed, toTree, areaWin, openFile, stayed }));

  // A box pinned to the top map stands there with "Unpin" in its window; a box of an area offers "Pin to" each level above it and sends the pin.
  await alone(true);
  await homeAt('');
  await home.evaluate(() => { Home.data = window.APOSTIL_EXAMPLE.homePinned; return Home.render(); });
  const pinnedBox = await home.$eval(nodeOf('pinned_1'), (g) => ({ name: g.textContent.trim(), dotted: getComputedStyle(g.firstElementChild).strokeDasharray }));
  await windowOf('pinned_1');
  const unpin = await home.$$eval('.win .tb .act a', (links) => links.map((a) => a.textContent));
  await homeAt('?diagram=lib-lending');
  await windowOf('service');
  const offers = await home.$$eval('.win .tb .act [data-pin]', (links) => links.map((a) => a.textContent));
  await home.click('.win .tb .act [data-pin]');
  const pinSent = await home.evaluate(() => window.apostilSent.at(-1));
  await alone(false);
  check('a box pinned to the top map stands there with a dotted edge and "Unpin" in its window; the window of a box of an area offers to pin it to the level above, and a click sends the pin',
    pinnedBox.name === 'Hold service' && pinnedBox.dotted !== 'none' && unpin.includes('Unpin') && offers.length === 1 && offers[0].startsWith('Pin to ')
      && pinSent?.type === 'pin' && pinSent.diagram === 'lib-lending' && pinSent.node === 'service' && pinSent.to === 'lib-top', JSON.stringify({ pinnedBox, unpin, offers, pinSent }));

  // The processes of the map: an area whose paths hold the first step of processes goes down to them, in three levels.
  const tasksPath = 'src/library/lending/requests.py';
  const drawing = () => home.evaluate(() => ({
    crumb: document.getElementById('crumb').textContent,
    names: [...document.querySelectorAll('#view g.node')].map((g) => g.textContent.trim()).sort(),
    quiet: [...document.querySelectorAll('#view g.node.elsewhere')].map((g) => g.textContent.trim()).sort(),
    boxes: [...document.querySelectorAll('#view g.cluster')].map((g) => g.textContent.trim()).filter((text) => text.endsWith('.py')).length,
    arrows: [...new Set([...document.querySelectorAll('#view g.edgeLabel')].map((el) => el.textContent.trim()).filter(Boolean))].sort(),
    dotted: document.querySelectorAll('#view path[class*="dotted"]:not(.hit)').length,
  }));
  await homeAt('');
  sentBefore = await sentCount();
  await into('routes');
  await homeSettled();
  const placeDrawn = await drawing();
  const placeSent = await ledSince(sentBefore);
  const processWin = await windowOf('q0');
  await away();
  sentBefore = await sentCount();
  await into('q0');
  await homeSettled();
  const oneProcess = await drawing();
  const processSent = (await ledSince(sentBefore)).filter((type) => type !== 'walk');
  await takePicture(home, '37-one-process.png');
  check('a click on an area that holds the first step of several processes opens them: one node for each with "N steps", joined by its handoff, a process of another place quiet, and the tree follows; the pointer on a process shows its summary; a click on it opens its top steps in one box for each of its 2 files, the step that calls into requests.py holding the steps there, with the arrows of the writer and its call out of the repo quiet',
    placeDrawn.crumb === 'Home›Processes of Web routes' && placeDrawn.names.join('|') === 'Answer a book request14 steps|Ask the library for a book7 steps|List the requests of a member4 steps'
      && placeDrawn.quiet.join() === 'Ask the library for a book7 steps' && placeDrawn.arrows.join() === 'the request row' && placeSent.filter((type) => type !== 'walk').join() === 'showInTree'
      && processWin.title === 'Answer a book request' && processWin.sub === '14 steps' && processWin.text === 'Stores the answer of a librarian and tells each member who asked for the book.'
      && oneProcess.crumb === 'Home›Processes of Web routes›Answer a book request' && oneProcess.boxes === 2 && oneProcess.names.length === 4 && oneProcess.names.includes('Answer one book request11 steps')
      && oneProcess.quiet.join() === 'json' && oneProcess.arrows.join() === '1 make the service,2 write the details,3 shape the request' && processSent.join() === '',
    JSON.stringify({ placeDrawn, placeSent, processWin, oneProcess, processSent }));
  await into('s0');
  await homeSettled();
  const stepOpened = await drawing();
  const stepWin = await windowOf('s7');
  await away();
  // Focusing a step node that maps to a note emits focusNote for an open side code tab and offers "Open code beside" in the focus line.
  await home.click(nodeOf('s7'));
  const focusNoteSent = await home.evaluate(() => window.apostilSent.filter((m) => m.type === 'focusNote').at(-1));
  const besideLink = await home.locator('.bar > .fc [data-open-beside]').textContent();
  await home.click('.bar > .fc [data-open-beside]');
  const besideSent = await home.evaluate(() => window.apostilSent.filter((m) => m.type === 'openFile').at(-1));
  check('focusing a process step node sends focusNote with its file and note lines, and "Open code beside" in the focus bar opens that file beside without stealing focus',
    focusNoteSent?.path === tasksPath && focusNoteSent?.lines?.join(',') === '62,67'
      && besideLink === 'Open code beside'
      && besideSent?.path === tasksPath && besideSent?.beside === true && besideSent?.preserveFocus === true && besideSent?.lines?.join(',') === '62,67',
    JSON.stringify({ focusNoteSent, besideLink, besideSent }));
  await into('s7');
  const leafSent = await home.evaluate(() => window.apostilSent.at(-1));
  const leafAt = await home.evaluate(() => Home.at);
  await home.click('#crumb a[data-trail="2"]');
  await homeSettled();
  const backProcess = await crumbOf();
  await home.click('#crumb a[data-trail="1"]');
  await homeSettled();
  const backPlace = await crumbOf();
  await home.click('#crumb a[data-trail="0"]');
  await homeSettled();
  const backHome = await crumbOf();
  // A node of an area that holds the first step of one process opens that process at once.
  await homeAt('?diagram=lib-lending');
  await into('requests');
  await homeSettled();
  const single = await drawing();
  check('a click on a step that holds one step with 9 inner steps opens those 9 at once, two branches dotted with their labels and the steps of other places quiet; the pointer on a step shows its note with its file and lines; a step with no inner steps opens its file at its line; the line leads back up each level; a node that holds the first step of one process opens it at once, with the steps of its one top step',
    stepOpened.crumb === 'Home›Processes of Web routes›Answer a book request›requests.py: Answer the request' && stepOpened.names.length === 11
      && stepOpened.quiet.join('|') === 'json|requests.py: Shape one request row' && stepOpened.dotted === 2 && stepOpened.arrows.includes('when the key repeats') && stepOpened.arrows.includes('if it is declined')
      && stepWin.title === 'Write the answer into the rows' && stepWin.sub === 'requests.py · lines 62-67' && stepWin.text === 'Writes the answer, the librarian and the key into each open request for the book.'
      && leafSent?.type === 'openFile' && leafSent.path === tasksPath && leafSent.line === 62 && leafAt === 'process:answer-request/2'
      && backProcess === 'Home›Processes of Web routes›Answer a book request' && backPlace === 'Home›Processes of Web routes' && backHome === 'Home'
      && single.crumb === 'Home›Lending: holds, requests and mails›Ask the library for a book' && single.names.join('|') === 'Clean the title and the ISBN|Give back the new request|Insert the request row|Limit the open requests|PostgreSQL|Refuse a book of the library|Refuse the same request twice|json',
    JSON.stringify({ stepOpened, stepWin, leafSent, leafAt, back: [backProcess, backPlace, backHome], single }));

  // The graphs of a file show the processes that have steps in it, with those steps lit; a click on a panel opens that process on Home.
  await homeAt(`?path=${encodeURIComponent(tasksPath)}`);
  await panelsDrawn();
  const processPanels = await home.$$eval('.pnl', (all) => all.map((el) => ({ line: el.querySelector('.pl .t').textContent, from: el.querySelector('.pl .fr').textContent, where: el.querySelector('.pl .in').textContent, lit: Number(el.querySelector('.pd').dataset.lit) })));
  await home.click('.pnl[data-panel="2"] .pl');
  await home.waitForURL(/diagram=process/, { timeout: 5000 }).catch(() => {});
  await homeDrawn();
  const fromPanel = await home.evaluate(() => ({ crumb: document.getElementById('crumb').textContent, lit: [...document.querySelectorAll('#view g.node.lit')].map((g) => nodeKey(g)).sort() }));
  check('the graphs of requests.py show its 3 processes after the map, each with its steps of that file lit and a line that says where they are; a click on the panel of a process opens it on Home with the same steps lit, one step after the graphs',
    processPanels.length === 5 && processPanels.slice(2).every((panel) => panel.from === 'process' && panel.lit > 0) && processPanels.slice(2).map((panel) => panel.line).join('|') === 'Answer a book request|List the requests of a member|Ask the library for a book'
      && processPanels[2].where === 'in 2 steps' && processPanels[4].where === 'in 6 steps' && fromPanel.crumb === `Home›${tasksPath}›Answer a book request` && fromPanel.lit.join() === 's0,s12',
    JSON.stringify({ processPanels, fromPanel }));

  // The graphs of one file: one panel for each diagram, the widest first, each with a lit part and a line that says where the path is; two panels in a row
  // at 1400 px and at 1060 px, the width of a tab beside the side bar of VS Code; the small panel of a sequence chart is filled by the chart, its lifelines
  // ending under the last message.
  const servicePath = 'src/library/lending/hold_service.py';
  await homeAt(`?path=${encodeURIComponent(servicePath)}`);
  await panelsDrawn();
  const graphs = await home.evaluate(() => {
    const panels = [...document.querySelectorAll('.pnl')];
    const rows = () => new Set(panels.map((el) => Math.round(el.getBoundingClientRect().top))).size;
    return {
      lines: panels.map((el) => `${el.querySelector('.pl .t').textContent} ${el.querySelector('.pl .fr').textContent}`), lit: panels.map((el) => Number(el.querySelector('.pd').dataset.lit)),
      words: panels.map((el) => el.querySelector('.in').textContent), rows: rows(), crumb: document.getElementById('crumb').textContent,
      sequence: panels.map((el) => el.querySelector('.pd svg')).filter((svg) => svg.querySelector('line.actor-line')).map((svg) => {
        const [, top, , height] = svg.getAttribute('viewBox').split(' ').map(Number);
        const panel = svg.closest('.pd').getBoundingClientRect();
        const drawn = svg.querySelector('rect.actor').getBoundingClientRect();
        return { lifelinesEnd: Math.round(Math.max(...[...svg.querySelectorAll('line.actor-line')].map((line) => Number(line.getAttribute('y2'))))), frameBottom: Math.round(top + height), frameHeight: Math.round(height), actorHeight: +(drawn.height / panel.height).toFixed(2) };
      }),
    };
  });
  await takePicture(home, '33-graphs-of-a-file.png');
  await home.setViewportSize({ width: 1060, height: 900 });
  const besideSideBar = await home.evaluate(() => { const boxes = [...document.querySelectorAll('.pnl')].map((el) => el.getBoundingClientRect()); return { rows: new Set(boxes.map((box) => Math.round(box.top))).size, width: Math.round(boxes[0].width) }; });
  await home.setViewportSize({ width: 1400, height: 900 });
  await home.click('.pnl[data-panel="1"] .pl');
  await home.waitForURL(/diagram=/, { timeout: 5000 }).catch(() => {});
  await homeDrawn();
  const large = await home.evaluate(() => ({ crumb: document.getElementById('crumb').textContent, lit: [...document.querySelectorAll('#view g.node.lit')].map((g) => nodeKey(g)) }));
  await homeAt(`?path=${encodeURIComponent('db/')}`);
  await home.waitForFunction(() => document.querySelectorAll('.pnl .pd[data-lit]').length >= 4, null, { timeout: 15000 });
  const scales = await home.$$eval('.pnl .pd[data-lit] svg', (all) => all.map((svg) => { const own = svg.viewBox.baseVal; const box = svg.getBoundingClientRect(); return +Math.min(box.width / own.width, box.height / own.height).toFixed(2); }));
  check('no panel of the graphs page draws its diagram larger than its own size: a small diagram stays small, a large one shrinks to fit', scales.length > 2 && scales.every((scale) => scale <= 1.01) && scales.some((scale) => scale < 0.9), JSON.stringify(scales));
  const [sequence] = graphs.sequence;
  check('the graphs of hold_service.py show one panel for each of its 5 diagrams, the map first, each with a lit part and a line under it that says where the path is ("in: Hold service"); two panels stand in a row at 1400 px and at 1060 px, large; the panel of a sequence chart is filled by the chart; opened from outside the line is "Home › the file"; a click on a panel of the map shows that diagram on Home with the same node lit',
    graphs.lines.length === 5 && graphs.lit.every((lit) => lit > 0) && /the map$/.test(graphs.lines[0]) && /the map$/.test(graphs.lines[1]) && /^Adds holds for books that are out change · branch/.test(graphs.lines[2])
      && graphs.words[1] === 'in: Hold service' && graphs.words.every((words) => /^in(: | \d+ )/.test(words) || words === 'in the whole diagram') && graphs.rows === Math.ceil(graphs.lines.length / 2) && besideSideBar.rows === graphs.rows && besideSideBar.width > 400
      && graphs.sequence.length === 1 && sequence.lifelinesEnd <= sequence.frameBottom && sequence.frameHeight < 600 && sequence.actorHeight > 0.05
      && graphs.crumb === `Home›${servicePath}` && large.crumb === `Home›${servicePath}›Lending: holds, requests and mails` && large.lit.join() === 'service',
    JSON.stringify({ graphs, besideSideBar, large }));

  // The path he followed: Home, a level down, a node to the graphs of its file, a panel to the change page, a part, Diffs; then back step by step.
  const pageDrawn = () => home.waitForFunction(() => typeof App === 'object' && (window.apostilRendered ?? 0) >= 1, null, { timeout: 15000 });
  const pageSettled = () => home.evaluate(() => App.drawing); // the drawing that a click asked for
  // The line with its folded steps read from the title of "…"; `shown` is what it shows.
  const lineOf = () => home.evaluate(() => {
    const crumb = document.getElementById('crumb');
    const whole = crumb.cloneNode(true);
    whole.querySelector('[data-unfold]')?.replaceWith(whole.querySelector('[data-unfold]').title.replaceAll(' › ', '›'));
    return { crumb: whole.textContent, shown: crumb.textContent, folded: Number(crumb.dataset.folded) };
  });
  const litNow = () => home.evaluate(() => [...document.querySelectorAll('#view g.node.lit')].map((g) => g.querySelector('[data-part]')?.dataset.part ?? nodeKey(g)).sort().join());
  await homeAt('');
  await into('lending');
  await homeSettled();
  await home.evaluate(() => walkTo(graphsStep('src/library/lending/hold_service.py'))); // as the icon of a file in the tree "Files" does; a click on a node never leads there
  await home.waitForURL(/path=/, { timeout: 5000 }).catch(() => {});
  await homeDrawn();
  await panelsDrawn();
  const walkGraphs = await lineOf();
  const graphsLit = await home.$$eval('.pnl .pd', (all) => all.map((el) => el.dataset.lit).join());
  await home.click('.pnl[data-panel="2"] .pl');
  await home.waitForURL(/page\.html/, { timeout: 5000 }).catch(() => {});
  await pageDrawn();
  const walkChange = await lineOf();
  const changeLit = await litNow();
  const changeTitle = await home.evaluate(() => App.page.title);
  const changeBold = await home.textContent('#crumb b');
  const walked = ['Home', 'Lending: holds, requests and mails', servicePath, changeTitle];
  await home.locator('.ovc', { has: home.locator('.ovn', { hasText: /^Hold service$/ }) }).click(); // the card of the part goes in
  await pageSettled();
  const walkPart = await lineOf();
  await home.click('.switch a[data-view="diffs"]');
  await pageSettled();
  const walkDiffs = await lineOf();
  await home.setViewportSize({ width: 370, height: 900 });
  await home.waitForFunction(() => Number(document.getElementById('crumb').dataset.folded) > 0, null, { timeout: 3000 }).catch(() => {});
  const folded = await lineOf();
  await takePicture(home, '51-folded-line-at-370.png');
  await home.click('#crumb [data-unfold]', { timeout: 3000 }).catch(() => {});
  const unfolded = await lineOf();
  check('from a map node to the graphs of its file to a panel to the change page, the line lists exactly those steps, the last one bold, and not the name of the repo; the diagram of a part adds a step, and "Diffs" adds a step; at 370 px the line folds its middle steps into "…" and keeps Home and the last step, and a click on "…" shows them',
    walkGraphs.crumb === walked.slice(0, 3).join('›') && walkChange.crumb === walked.join('›') && !/library-app/.test(walkChange.crumb) && changeBold === changeTitle && changeLit === 'hold-service'
      && walkPart.crumb === [...walked, 'Hold service'].join('›') && walkDiffs.crumb === [...walked, 'Hold service', 'Diffs'].join('›')
      && folded.folded > 0 && /^Home›…›/.test(folded.shown) && folded.shown.endsWith('›Diffs') && folded.crumb === walkDiffs.crumb && unfolded.shown === walkDiffs.crumb && unfolded.folded === 0,
    JSON.stringify({ walkGraphs: walkGraphs.crumb, walkChange: walkChange.crumb, changeBold, changeLit, walkPart: walkPart.crumb, walkDiffs: walkDiffs.crumb, folded, unfolded }));
  await home.setViewportSize({ width: 1400, height: 900 });
  await home.click('#crumb a[data-trail="3"]');
  await pageSettled();
  const backChange = await lineOf();
  const backLit = await litNow();
  const backView = await home.evaluate(() => App.state.view);
  await home.click('#crumb a[data-trail="2"]');
  await home.waitForURL(/home\.html\?path=/, { timeout: 5000 }).catch(() => {});
  await homeDrawn();
  await panelsDrawn();
  const backGraphs = await lineOf();
  const backGraphsLit = await home.$$eval('.pnl .pd', (all) => all.map((el) => el.dataset.lit).join());
  await home.click('#crumb a[data-trail="1"]');
  await home.waitForURL(/home\.html\?diagram=lib-lending/, { timeout: 5000 }).catch(() => {});
  await homeDrawn();
  const backLower = await lineOf();
  await home.mouse.move(2, 2);
  await home.keyboard.press('Alt+ArrowLeft');
  await homeSettled();
  const backTop = await lineOf();
  const topNodes = await home.$$eval('#view g.node.go', (all) => all.length);
  await home.goto(`file://${pageFile}`);
  await pageDrawn();
  const fromList = await lineOf();
  check('back along the line: the step of the change shows it with the same parts lit, the step of the graphs shows them with the same nodes lit, the step of a map diagram shows it on Home, and Alt+Left goes one step back to the top map; a change opened from outside a page (the list) has the line "Home › the change"',
    backChange.crumb === walked.join('›') && backLit === changeLit && backView === 'diagram' && backGraphs.crumb === walked.slice(0, 3).join('›') && backGraphsLit === graphsLit
      && backLower.crumb === walked.slice(0, 2).join('›') && backTop.crumb === 'Home' && topNodes === 8 && fromList.crumb === `Home›${changeTitle}`,
    JSON.stringify({ backChange: backChange.crumb, backLit, backView, backGraphs: backGraphs.crumb, backGraphsLit, backLower: backLower.crumb, backTop: backTop.crumb, topNodes, fromList: fromList.crumb }));

  // Twenty panels in a narrow tab: only those near the view are drawn at first, the rest when they come into view.
  await home.setViewportSize({ width: 370, height: 900 });
  await homeAt(`?path=${encodeURIComponent(servicePath)}`);
  const twenty = await home.evaluate(async () => {
    const until = (ok) => new Promise((done, fail) => { const end = performance.now() + 10000; const poll = () => (ok() ? done() : performance.now() > end ? fail(new Error('the panels in view were not drawn')) : requestAnimationFrame(poll)); poll(); });
    const nearDrawn = () => [...document.querySelectorAll('.pnl')].filter((el) => el.getBoundingClientRect().top < innerHeight + 150 && el.getBoundingClientRect().bottom > -150).every((el) => el.querySelector('.pd[data-lit]'));
    const panels = Home.data.panels;
    Home.data = { ...Home.data, panels: Array.from({ length: 20 }, (_, index) => panels[index % panels.length]) };
    const started = performance.now();
    await Home.render();
    const ms = performance.now() - started;
    await until(nearDrawn);
    const first = document.querySelectorAll('.pnl .pd svg').length;
    while (scrollY + innerHeight < document.documentElement.scrollHeight - 1) { scrollBy(0, innerHeight); await until(nearDrawn); }
    return { ms: Math.round(ms), first, all: document.querySelectorAll('.pnl .pd svg').length };
  });
  check('with twenty panels the page draws at once, only the panels in view first and the rest as they come into view', twenty.ms < 200 && twenty.first < 20 && twenty.all === 20, JSON.stringify(twenty));

  // A wide made-up map at 1280 by 860: it opens at a size where the words read (at least 11 px), at the start of its flow; a double click fits it whole.
  await home.setViewportSize({ width: 1280, height: 860 });
  await homeAt('');
  const wideMap = await home.evaluate(async () => {
    const names = ['Browser', 'Dev server', 'Router', 'Login', 'Session store', 'Catalogue API', 'Search index', 'Loans API', 'Holds queue', 'Mailer', 'Reports', 'Archive', 'Backup', 'Audit log'];
    const top = Home.data.map.diagrams.find((diagram) => diagram.id === Home.data.map.top);
    top.mermaid = `flowchart LR\n${names.map((name, index) => `  n${index}["${name}"]`).join('\n')}\n${names.slice(1).map((_, index) => `  n${index} --> n${index + 1}`).join('\n')}\n  n2 --> n7\n  n5 --> n11`;
    top.graph = { nodes: {}, edges: [] };
    top.nodes = {};
    await Home.render();
    const measure = () => {
      const stage = document.querySelector('#view.surface');
      const svg = stage.querySelector('svg');
      const scale = svg.getBoundingClientRect().width / Number(svg.getAttribute('viewBox').split(' ')[2]);
      const label = [...stage.querySelectorAll('g.node .nodeLabel')].find((el) => el.textContent === 'Browser');
      const card = stage.getBoundingClientRect();
      const first = label.closest('g.node').getBoundingClientRect();
      return { label: +label.getBoundingClientRect().height.toFixed(1), font: +(parseFloat(getComputedStyle(label).fontSize) * scale).toFixed(1), startInView: first.left >= card.left && first.right <= card.right && first.top >= card.top && first.bottom <= card.bottom };
    };
    const opened = measure();
    const stage = document.querySelector('#view.surface');
    const box = stage.getBoundingClientRect();
    stage.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: box.left + 4, clientY: box.bottom - 4 }));
    const whole = measure();
    return { opened, whole };
  });
  check('a wide map opens at a size where its words read, at least 11 px high, with the start of the flow in view; a double click fits it whole',
    wideMap.opened.label >= 11 && wideMap.opened.font >= 11 && wideMap.opened.startInView && wideMap.whole.font < wideMap.opened.font, JSON.stringify(wideMap));
  await home.setViewportSize({ width: 1400, height: 900 });

  // The calm states: a path in no diagram, and a repo with no map (the wordmark, one press for each installed app that maps the repo, the line of the
  // next step; in a 370 px tab it fits).
  await homeAt('?path=nothing.txt');
  const nothing = await home.textContent('#view');
  await homeAt('?nomap=1');
  const noMap = await home.evaluate(() => ({ line: document.querySelector('.nomap p').textContent, actions: [...document.querySelectorAll('[data-write]')].map((a) => a.textContent), quiet: [...document.querySelectorAll('.nomap > p.quiet')].map((p) => p.textContent), svg: !!document.querySelector('#view svg:not(.chev)') }));
  await takePicture(home, '34-home-with-no-map.png');
  await home.click('[data-write="claude-code"]');
  const wrote = await home.evaluate(() => window.apostilSent.find((message) => message.type === 'writeMap'));
  await home.click('.nomap [data-other-app]');
  const other = await home.evaluate(() => window.apostilSent.find((message) => message.type === 'anotherApp'));
  // With one installed app: no "Another app", and the quiet line names that app.
  const oneApp = await home.evaluate(async () => { Home.data = { ...Home.data, apps: ['codex'], mapApp: 'codex' }; await Home.render(); return { quiet: document.querySelector('.nomap > p.quiet').textContent, link: !!document.querySelector('[data-other-app]') }; });
  await homeAt('?nomap=1');
  const NEXT_LINES = 'Your agent apps do not have the Apostil skills yet. Set up for agents';
  const markPage = () => home.evaluate(() => {
    const mark = document.querySelector('.nomap .wordmark').getBoundingClientRect();
    const view = document.documentElement.clientWidth;
    return {
      loaded: document.querySelector('.nomap .wordmark').naturalWidth > 0, width: Math.round(mark.width),
      centred: Math.abs(mark.left + mark.width / 2 - view / 2) < 2, middle: mark.top > 120, ask: document.querySelectorAll('.nomap > p.quiet')[1].textContent,
      next: [...document.querySelectorAll('.nomap .next p')].map((p) => p.textContent).join('|'), wide: document.documentElement.scrollWidth <= view,
    };
  });
  const marked = await markPage();
  await home.setViewportSize({ width: 370, height: 900 });
  const narrowMark = await markPage();
  await home.setViewportSize({ width: 1400, height: 900 });
  await home.evaluate(() => { window.apostilSent.length = 0; });
  await home.click('.nomap [data-setup]');
  const nextSent = await home.evaluate(() => window.apostilSent.map((message) => message.type).filter((type) => type !== 'pointer').join());
  check('a path in no diagram shows one calm line; a repo with no map shows one calm line, one press "Map this repo" (a click asks VS Code to start the app that it names in a quiet line under it; "Another app" asks VS Code to pick one, and is not there with one installed app), the wordmark large and centred, what the press does, and the line of the next step whose link asks VS Code to set up; in a 370 px tab it fits',
    nothing === 'nothing.txt is a part of no diagram yet.' && noMap.line === 'This repo has no map and no notes yet.' && noMap.actions.join() === 'Map this repo' && noMap.quiet[0] === 'Starts a new Claude Code session. Another app' && !noMap.svg && wrote?.app === 'claude-code' && !!other
      && oneApp.quiet === 'Starts a new Codex session. ' && !oneApp.link
      && marked.loaded && marked.width >= 280 && marked.centred && marked.middle && marked.ask === 'A new agent session reads the repo, draws its map and writes notes beside your code. It takes a few minutes and changes no file of the repo.' && marked.next === NEXT_LINES
      && nextSent === 'setUp' && narrowMark.width < 370 && narrowMark.centred && narrowMark.wide,
    JSON.stringify({ nothing, noMap, other, oneApp, marked, narrowMark, nextSent }));

  // A repo with a .apostilignore: one more quiet line under the press, with the counts by path, and "Edit" that opens the file. With none (the example), no line.
  await homeAt('?nomap=1');
  const scoped = await home.evaluate(async () => {
    Home.data = { ...Home.data, scope: { leftOut: 140, added: 12 } };
    await Home.render();
    window.apostilSent.length = 0;
    const quiet = [...document.querySelectorAll('.nomap > p.quiet')];
    quiet.at(-1).querySelector('[data-edit-scope]')?.click();
    return { lines: quiet.length, last: quiet.at(-1).textContent, sent: window.apostilSent.filter((message) => message.type !== 'pointer') };
  });
  check('with a .apostilignore and no map, one quiet line under the press says how many files it leaves out and adds, and "Edit" asks VS Code to open the file; with none, no line',
    noMap.quiet.length === 2 && scoped.lines === 3 && scoped.last === 'Your .apostilignore leaves out 140 files and adds 12. Edit'
      && JSON.stringify(scoped.sent) === JSON.stringify([{ type: 'openFile', path: '.apostilignore' }]),
    JSON.stringify({ quiet: noMap.quiet, scoped }));

  // Right after the press, the control of the map run: the model of the lead at Medium, as everywhere else; its menu has one model list and the efforts. A
  // choice goes with the press, and no writer: the writers are always the smallest model at Medium (teamFrom and teamRun in shared/models.ts).
  await homeAt('?nomap=1');
  const team = { words: await home.textContent('.nomap .runpick .rp').catch(() => '') };
  await home.mouse.move(5, 5);
  await takePicture(home, '82-the-control-of-the-map-at-its-default.png');
  await home.click('.nomap [data-rp-open]', { timeout: 3000 }).catch(() => {});
  team.heads = await home.$$eval('.nomap .rmenu .ph', (heads) => heads.map((head) => head.textContent));
  await home.click('.nomap [data-rp-model="opus"]', { timeout: 3000 }).catch(() => {});
  await home.click('.nomap [data-rp-effort="xhigh"]', { timeout: 3000 }).catch(() => {});
  team.open = await home.$$eval('.nomap .rmenu', (all) => all.length);
  await home.mouse.click(5, 5); // a click outside closes the menu
  team.closed = await home.$$eval('.nomap .rmenu', (all) => all.length) === 0;
  team.chosen = (await home.textContent('.nomap .runpick .rp').catch(() => '')).trim();
  await home.click('[data-write="claude-code"]');
  team.sent = await home.evaluate(() => window.apostilSent.filter((message) => message.type === 'writeMap').pop());
  check('right after the press "Map this repo" one quiet control says the model of the run and its effort, "Sonnet 5.5 · Medium"; its menu has one model list and the efforts, as on a comment card, a choice stays while the menu is open, a click outside closes it, and the press sends the model and the effort and no writer',
    team.words.trim() === 'Sonnet 5.5 · Medium' && team.heads.join() === 'Model,Effort' && team.open === 1 && team.closed
      && team.chosen === 'Opus 5.5 · Extra' && JSON.stringify(team.sent) === JSON.stringify({ type: 'writeMap', app: 'claude-code', team: { app: 'claude-code', lead: 'opus', effort: 'xhigh' } }),
    JSON.stringify(team));

  // The line of a map run, from the made-up records of example-data.ts. While a run writes: which session, and what is saved so far.
  const SAVED = 'overview, 3 of 8 areas, notes of 40 files';
  /** The line of the map run as Home shows it: its words, what "Open the session" says it does, its presses, and anything in it or beside it that moves. */
  const runLine = () => home.evaluate(() => {
    const line = document.querySelector('.maprun');
    return line && {
      text: line.textContent, state: line.dataset.run, tip: line.querySelector('span[title]')?.title, opens: line.querySelector('[data-open-run]')?.title,
      presses: [...document.querySelectorAll('[data-write]')].map((a) => a.textContent),
      moves: [line, ...line.querySelectorAll('*:not(.spin)'), ...document.querySelectorAll('.nomap .dot')].filter((el) => getComputedStyle(el).animationName !== 'none').length,
      firstLine: document.querySelector('.nomap p')?.textContent, nodes: document.querySelectorAll('#view g.node.go').length, lines: document.querySelectorAll('.maprun').length,
      underHead: !!document.querySelector('#summary .maprun'), bar: line.querySelector('.ovbar i')?.style.width ?? '', chart: !!document.querySelector('#view > .runchart'),
    };
  });
  await homeAt('?run=desktop');
  const ownRun = await runLine();
  await takePicture(home, '35-home-while-a-map-run-writes.png');
  await home.click('.maprun [data-open-run]', { timeout: 3000 }).catch(() => {});
  const opened = await home.evaluate(() => window.apostilSent.find((message) => message.type === 'openMapSession'));
  await homeAt('?run=terminal');
  const terminalRun = await runLine();
  await homeAt('?nomap=1&run=home');
  const homeRun = await runLine();
  homeRun.chartLink = await home.$$eval('[data-run-chart]:not([hidden])', (all) => all.length);
  await homeAt('?ran=1');
  const ran = await home.evaluate(() => { const link = document.getElementById('lastrun'); return { text: link.textContent, shown: !link.hidden, tip: link.title, right: Math.round(innerWidth - link.getBoundingClientRect().right) }; });
  await takePicture(home, '35-home-after-a-run-of-home.png');
  await home.click('#lastrun', { timeout: 3000 }).catch(() => {});
  ran.sent = await home.evaluate(() => window.apostilSent.some((message) => message.type === 'openMapChart'));
  await home.goto(`file://${listFile}?run=1`);
  await home.waitForFunction(() => window.apostilListDone, null, { timeout: 5000 });
  const homeRow = await home.$eval('.cl .home', (row) => ({ text: row.textContent, state: row.querySelector('.state')?.textContent }));
  check('while a map run writes, Home says in one quiet line "Mapping…" with the turning mark and the bar of the run (the session and what is saved so far stand in the tooltip), and nothing else in it moves: on the map, for a session of the desktop app with "Open the session", which opens it in its app (a click asks VS Code to open it), and its chart in the frame; for a session in a terminal with "Open the session", which opens a terminal that continues it; in a repo with no map, for the run of Home, under the head in place of the press, with no link to its chart, which the frame holds; after the run of Home ended, "Map run" at the right of the head opens the tab "Map run"; and the row "Home" of the list says "writing the map"',
    ownRun?.text === 'Mapping… · Open the session' && ownRun.lines === 1 && ownRun.chart && ownRun.nodes === 0 && ownRun.moves === 0 && /^\d+%$/.test(ownRun.bar) && ownRun.presses.length === 0
      && ownRun.tip === `Claude Code session "Map of library-app" · ${SAVED}\nSession 1a2b3c4d-0000-4000-8000-00000000cafe\nAreas: Lending, Desk, Catalogue` && ownRun.opens === 'Opens the session in its app' && !!opened
      && terminalRun?.text === 'Mapping… · Open the session' && terminalRun.opens === 'Opens a terminal of VS Code that continues the session'
      && homeRun?.text === 'Mapping…' && homeRun.chartLink === 0 && ran.text === 'Map run' && ran.shown && ran.right < 150 && ran.sent && /one time axis/.test(ran.tip) && homeRun.underHead && homeRun.presses.length === 0 && homeRun.moves === 0 && !homeRun.opens
      && homeRow.state === 'writing the map' && homeRow.text === 'Home⎇ mainlibrary-appwriting the map',
    JSON.stringify({ ownRun, opened, terminalRun, homeRun, ran, homeRow }));

  // After a run that stopped: one short line, "Map stopped · Continue · Cancel", and the rest in its tooltip.
  await homeAt('?nomap=1&run=stopped');
  const stoppedNoMap = await runLine();
  await takePicture(home, '36-home-after-a-map-run-stopped.png');
  await homeAt('?run=stopped');
  const stoppedOnMap = await runLine();
  stoppedOnMap.summary = await home.textContent('#summary');
  await takePicture(home, '36-home-after-a-map-run-stopped-on-the-map.png');
  await home.click('.maprun [data-continue-run]', { timeout: 3000 }).catch(() => {});
  await home.click('.maprun [data-cancel-run]', { timeout: 3000 }).catch(() => {});
  const goneOn = await home.evaluate(() => ['continueMap', 'cancelMap'].every((type) => window.apostilSent.some((message) => message.type === type)));
  check('after a map run that stopped, Home says only "Map stopped · Continue · Cancel", the session and what was saved in its tooltip: in a repo with no map in place of its first line, above the press that maps the repo; on the map alone in the line under the head, with no age of the map; "Continue" asks VS Code to go on with it, "Cancel" to end it',
    stoppedNoMap?.text === 'Map stopped · Continue · Cancel' && stoppedNoMap.state === 'stopped' && stoppedNoMap.firstLine === stoppedNoMap.text && stoppedNoMap.lines === 1 && /^The map run of Claude Code session "Map of library-app" stopped after /.test(stoppedNoMap.tip)
      && stoppedNoMap.presses.join() === 'Map this repo'
      && stoppedOnMap?.text === 'Map stopped · Continue · Cancel' && stoppedOnMap.summary === 'Map stopped · Continue · Cancel' && stoppedOnMap.presses.length === 0 && stoppedOnMap.nodes === 8 && stoppedOnMap.lines === 1 && goneOn,
    JSON.stringify({ stoppedNoMap, stoppedOnMap, goneOn }));

  // After a stop of a run with a plan: the line and the cards keep the share that is done, on a quiet bar with no turning mark, and nothing moves.
  await homeAt('?run=halted');
  const halted = await home.evaluate(() => ({
    line: document.querySelector('.maprun')?.textContent,
    bars: [...document.querySelectorAll('.ovw')].map((work) => ({ stopped: work.classList.contains('stopped'), spin: !!work.querySelector('.spin'), width: work.querySelector('.ovbar i').style.width, number: work.querySelector('.ovp')?.textContent })),
    moving: document.querySelectorAll('.moving, .hatch.moving').length,
    time: document.getElementById('runtime')?.hidden,
  }));
  await takePicture(home, '36-1-home-after-a-planned-map-run-stopped.png');
  check('after a planned map run stopped, the line reads "Map stopped", a quiet bar and its percent, then "Continue" and "Cancel"; the cards of the areas with work left keep their percent on a quiet bar; no turning mark, no sliding stripes, no time left',
    /^Map stopped\d+% · Continue · Cancel$/.test(halted.line ?? '') && halted.bars.length === 3 && halted.bars.every((bar) => bar.stopped && !bar.spin && bar.width === bar.number) && halted.moving === 0 && halted.time === true,
    JSON.stringify(halted));

  // The tab "Map run", from the made-up map session of example-data.ts as the real reader reads it: 10 minutes in, and after the run ended.
  const chartNow = () => home.evaluate(() => {
    const plot = document.querySelector('.mr-plot svg');
    return {
      head: document.querySelector('.mr-head')?.textContent, numbers: document.querySelector('.mr-nums')?.textContent,
      thinks: plot.querySelectorAll('.mr-think').length, commands: plot.querySelectorAll('.mr-command').length,
      writers: [...plot.querySelectorAll('.mr-writer .mr-bar')].map((bar) => bar.getAttribute('class').replace('mr-bar k-', '')),
      lefts: [...plot.querySelectorAll('.mr-writer .mr-bar')].map((bar) => bar.getBoundingClientRect().left), dots: plot.querySelectorAll('.mr-writer circle').length,
      now: plot.querySelectorAll('.mr-now').length, ahead: plot.querySelectorAll('.mr-ahead').length, alone: plot.querySelectorAll('.mr-alone').length,
      key: [...document.querySelectorAll('.mr-key span')].map((item) => item.textContent).join(', '), width: Math.round(plot.getBoundingClientRect().width),
    };
  });
  await homeAt('?chart=live');
  const live = await chartNow();
  await home.hover('.mr-writer[data-writer="2"] .mr-bar', { force: true });
  const writerWindow = await home.waitForSelector('.win', { timeout: 3000 }).then(() => home.evaluate(() => document.querySelector('.win').innerText.replace(/\s+/g, ' ').trim()), () => '');
  await home.evaluate(() => new Promise((done) => { // a new chart comes, and Home has handled it
    addEventListener('message', () => Home.drawing.then(done), { once: true });
    postMessage({ type: 'data', data: window.APOSTIL_EXAMPLE.charts.live }, '*');
  }));
  const keptOpen = await home.evaluate(() => ({ open: !!document.querySelector('.win'), drawn: window.apostilRendered }));
  await takePicture(home, '94-the-live-chart-of-a-map-run.png');
  await away();
  await home.waitForFunction(() => window.apostilRendered >= 2, null, { timeout: 3000 }).catch(() => {});
  const drawnAfter = await home.evaluate(() => window.apostilRendered);
  check('the tab "Map run" while a run writes: its head says how long it writes and the minutes left, a line of numbers, the lead row with its thinking and its command, the writers in the order of their starts in the colours of their kinds with a dot on the running one, the alone band, the now line and the striped minutes left, a key of the kinds it has; a hover on a writer shows its task, model, minutes and tokens, a new chart does not close that window, and it is drawn when the window closes',
    live.head === 'Map runClaude Code session 1a2b3c4d · lead Sonnet 5.5 · Medium · writers Haiku 5.5 · MediumWriting · 10 min so far · about 7 min left'
      && live.numbers === '1 writer runs now3 donelead busy 3 min of 101k tokens written' && live.thinks === 5 && live.commands === 1
      && live.writers.join() === 'diagram,notes,process,service' && live.lefts.every((left, at) => at === 0 || left >= live.lefts[at - 1]) && live.dots === 1
      && live.now === 1 && live.ahead === 1 && live.alone === 1 && live.width > 1000
      && live.key === 'Lead thinks and writes, Lead runs a command, Diagrams, Notes, Processes, Services and marks, Lead alone'
      && writerWindow === 'Process: lending-0a1b2c Haiku 5.5 · Medium · running 8.4 min 200 tokens written so far' && keptOpen.open && keptOpen.drawn === 1 && drawnAfter === 2,
    JSON.stringify({ live, writerWindow, keptOpen, drawnAfter }));
  const placed = await home.evaluate(() => {
    const plot = document.querySelector('.mr-plot svg');
    const frame = plot.getBoundingClientRect();
    const at = (selector, edge = 'left') => (plot.querySelector(selector).getBoundingClientRect()[edge] - frame.left) / frame.width;
    return { now: at('.mr-now'), word: at('.mr-nowword') < at('.mr-now') && at('.mr-nowword', 'right') > at('.mr-now'), ahead: at('.mr-ahead'), track: at('.mr-track', 'right'), bar: at('.mr-writer.runs .mr-bar', 'right'),
      dot: (at('.mr-writer.runs circle') + at('.mr-writer.runs circle', 'right')) / 2, share: Home.data.now / (Home.data.now + Home.data.minutesLeft * 60_000) };
  });
  const near = (share) => Math.abs(share - placed.now) < 0.002;
  check('in the tab "Map run" a chart that is drawn again has the now line with its word where the clock is, not at the start of the axis, and the striped minutes, the lead track, the running bar and its dot end or start there',
    placed.now >= placed.share - 0.002 && placed.now < placed.share + 0.03 && placed.word && near(placed.ahead) && near(placed.track) && near(placed.bar) && near(placed.dot), JSON.stringify(placed));
  await homeAt('?chart=done');
  const doneChart = await chartNow();
  await takePicture(home, '94-the-chart-of-a-map-run-that-is-done.png');
  check('the tab "Map run" after the run ended says "Done in 12 min", counts its writers, and has no now line and no striped minutes left',
    /Done in 12 min$/.test(doneChart.head) && doneChart.numbers.startsWith('4 writers') && doneChart.now === 0 && doneChart.ahead === 0 && doneChart.dots === 0 && doneChart.writers.length === 4, JSON.stringify(doneChart));
  const sharedRows = await home.evaluate(() => new Promise((done) => {
    const chart = structuredClone(window.APOSTIL_EXAMPLE.charts.done);
    const service = chart.writers.find((writer) => writer.kind === 'service');
    chart.writers.push({ ...service, id: 'later', from: service.to + 60_000, to: service.to + 120_000 });
    addEventListener('message', () => Home.drawing.then(() => done([...document.querySelectorAll('.mr-writer .mr-bar')].map((bar) => {
      const box = bar.getBoundingClientRect();
      return { y: Math.round(box.top), left: box.left, right: box.right };
    }))), { once: true });
    postMessage({ type: 'data', data: chart }, '*');
  }));
  const rowsOf = [...new Set(sharedRows.map((bar) => bar.y))];
  check('in the tab "Map run" a writer that starts after another writer ended shares its row, so a big run fits on one screen; no two bars in a row overlap',
    sharedRows.length === 5 && rowsOf.length === 4 && sharedRows[4].y === sharedRows[3].y
      && rowsOf.every((y) => sharedRows.filter((bar) => bar.y === y).every((bar, at, row) => at === 0 || bar.left > row[at - 1].right)), JSON.stringify(sharedRows));

  // Home while a run of the whole map writes, from the made-up runs with a plan of the work in example-data.ts (the time left comes from the plan).
  const runState = () => home.evaluate(() => {
    const view = document.getElementById('view');
    const frame = view.getBoundingClientRect();
    const fill = view.querySelector(':scope > .runbar > i');
    const time = document.getElementById('runtime');
    const cards = document.getElementById('cards').hidden ? [] : [...document.querySelectorAll('#cards .ovc')];
    return {
      time: time.hidden ? '' : time.querySelector('.rt')?.textContent ?? '', timeRight: Math.round(innerWidth - time.getBoundingClientRect().right),
      line: document.querySelector('#summary .maprun')?.textContent ?? '', wordmark: !!document.querySelector('.wordmark'), crumb: document.getElementById('crumb').textContent,
      chart: { thinks: view.querySelectorAll('.mr-plot .mr-think').length, writers: view.querySelectorAll('.mr-plot .mr-writer').length, head: !!view.querySelector('.mr-head') }, mapNodes: view.querySelectorAll('g.node.go').length,
      sketch: !!view.querySelector(':scope > svg.sketch'), shimmer: getComputedStyle(view.querySelector('.sketch .sks') ?? view).animationName,
      bar: fill && { width: fill.style.width, top: Math.round(fill.getBoundingClientRect().top - frame.top), height: Math.round(fill.getBoundingClientRect().height) },
      aheadMinutes: (() => {
        const ahead = view.querySelector('.mr-plot .mr-ahead');
        const now = view.querySelector('.mr-plot .mr-now');
        return ahead && now ? Math.round((parseFloat(ahead.getAttribute('width')) / parseFloat(now.getAttribute('x1'))) * (Home.data.chart.now / 60_000)) : null;
      })(),
      nodes: Object.fromEntries([...view.querySelectorAll('g.node')].filter((g) => /\brn-/.test(g.getAttribute('class'))).map((g) => [nodeKey(g), g.classList.contains('rn-working') ? 'working' : 'other'])),
      cards: cards.map((card) => ({
        title: card.querySelector('.ovn').textContent, state: /run-(\w+)/.exec(card.className)?.[1] ?? 'done', spin: getComputedStyle(card.querySelector('.ovh .spin') ?? card).animationName,
        bar: card.querySelector('.ovbar i')?.style.width ?? '', sketch: !!card.querySelector('.ovb .sketch'), content: !!card.querySelector('.ovb svg:not(.sketch), .ovf'),
        edge: getComputedStyle(card).borderTopStyle, empty: !card.querySelector('.ovb').children.length,
      })),
      fills: Math.round(frame.bottom) > innerHeight - 40, scrolls: document.documentElement.scrollHeight > innerHeight, rendered: window.apostilRendered,
    };
  });
  const cardsDrawn = () => home.waitForFunction(() => [...document.querySelectorAll('#cards .ovc')].every((card) => card.hasAttribute('data-drawn')), null, { timeout: 10000 }).catch(() => {});

  // Before the overview is saved: the chart of the run in the frame, the sketch of the map in the first card, the line under the head.
  await homeAt('?nomap=1&run=reading');
  const reading = await runState();
  await takePicture(home, '84-1-before-the-overview.png');
  check('before the overview of a run of Home is saved, the frame holds the live chart of the run (the lead row and the writers, no head of its own) in place of the wordmark, and the one card is the overview as a soft sketch that shimmers slowly; the line of the run stands under the head; the time left shows from the start, from the code lines of the repo, and the frame has no bar',
    reading.chart.thinks > 0 && reading.chart.writers === 4 && !reading.chart.head && !reading.sketch && !reading.wordmark && /^About \d+ min left$/.test(reading.time) && reading.line.startsWith('Mapping…')
      && !reading.bar && reading.cards.length === 1 && reading.cards[0].title === 'Overview' && reading.cards[0].sketch && reading.cards[0].state === 'working', JSON.stringify(reading));

  // While the areas load: the states of the nodes of the top map and of their cards, the bar and the time.
  await homeAt('?run=areas');
  await cardsDrawn();
  const loading = await runState();
  await takePicture(home, '84-2-areas-loading.png');
  const cardOf = (title) => loading.cards.find((card) => card.title === title) ?? {};
  const working = loading.cards.filter((card) => card.state === 'working');
  const [withDiagram, withoutDiagram] = [cardOf('Web routes'), working.find((card) => card.title !== 'Web routes') ?? {}];
  const done = loading.cards.filter((card) => card.state === 'done');
  const TOP_MAP = await home.evaluate(() => diagramOf(Home.data.map.top).title);
  check('while the areas load, the frame holds the live chart of the run, and the first card is the top map drawn small, before the cards of the areas; an area that writers work on shows a turning mark and its own bar over its content, its diagram or its files, so the map stays readable, and a card whose area is done shows its diagram or files; the time stays, the striped minutes of the chart are as many as it says, and the frame has no bar of its own',
    loading.chart.thinks > 0 && loading.chart.writers === 4 && loading.mapNodes === 0 && loading.cards[0]?.title === TOP_MAP && loading.cards[0].content
      && working.length === 2 && working.every((card) => card.spin === 'ov-turn') && withDiagram.content && !withDiagram.sketch && withDiagram.bar === '45%' && withoutDiagram.content && !withoutDiagram.sketch && withoutDiagram.bar === '20%'
      && done.length === 7 && done.every((card) => card.content && card.edge === 'solid')
      && !loading.bar && /^About \d+ min left$/.test(loading.time) && loading.aheadMinutes === Number(loading.time.match(/\d+/)[0]), JSON.stringify(loading));

  // A part of the map with no diagram of its own: the pattern of its node (in the drawing at `where`), its card and the frame; and each bar with its number.
  const hatchState = (where) => home.evaluate((at) => {
    const node = (key) => document.querySelector(`${at} g.node[id*="flowchart-${key}-"]`);
    const pattern = (key) => {
      const id = /url\("?#([^")]+)/.exec(node(key)?.querySelector(':scope > :is(rect,polygon,path)')?.style.fill ?? '')?.[1];
      return id ? document.getElementById(id).getAttribute('class') : '';
    };
    const card = (key) => document.querySelector(`#cards .ovc[data-node="${key}"]`)?.className ?? '';
    return {
      routes: pattern('routes'), lending: pattern('lending'), quiet: getComputedStyle(node('routes')?.querySelector('.nodeLabel, text') ?? document.body).color, routesCard: card('routes'), lendingCard: card('lending'),
      bars: [...document.querySelectorAll('.ovw')].map((work) => [work.querySelector('.ovbar i').style.width, work.querySelector('.ovp')?.textContent]),
      summary: document.getElementById('summary').textContent, frame: document.getElementById('view').className,
    };
  }, where);
  const hatchRun = await hatchState('#cards .ovc[data-card="0"]');

  const moving = () => home.evaluate(() => {
    const plot = document.querySelector('#view .mr-plot svg');
    const box = (selector) => plot.querySelector(selector).getBoundingClientRect();
    return { now: box('.mr-now').left, bar: box('.mr-writer.runs .mr-bar').width, ahead: box('.mr-ahead').width, left: box('.mr-writer.runs .mr-bar').left,
      dot: getComputedStyle(plot.querySelector('.mr-writer.runs circle')).animationName, still: getComputedStyle(plot.querySelector('.mr-writer:not(.runs) .mr-bar')).animationName };
  });
  const before = await moving();
  await home.waitForTimeout(2200);
  const after = await moving();
  check('while a run writes, the dot at the end of a running writer breathes slowly, and the now line and the running bars move on with the clock while the striped minutes left get shorter by as much; a writer that is done stays still',
    after.dot === 'mr-breathe' && after.still === 'none' && after.now - before.now > 0.5 && after.now - before.now < 3 && after.left === before.left && Math.abs((after.bar - before.bar) - (after.now - before.now)) < 0.1 && Math.abs((before.ahead - after.ahead) - (after.now - before.now)) < 0.1,
    JSON.stringify({ before, after }));

  // A click on the card of the top map shows the map in the frame as a step of its own, with the states of the areas on its nodes; "Home" in the line goes back to the chart.
  await home.click('#cards .ovc[data-card="0"]');
  await homeSettled();
  const mapChosen = await runState();
  await home.click('#crumb a', { timeout: 3000 }).catch(() => {});
  await homeSettled();
  const chartAgain = await runState();
  check('during a run a click on the card of the top map shows the map in the frame, as the step after "Home", with the accent edge on the areas that writers work on and the cards of the areas; "Home" goes back to the chart',
    mapChosen.mapNodes === 8 && mapChosen.chart.writers === 0 && mapChosen.crumb === `Home›${TOP_MAP}` && JSON.stringify(mapChosen.nodes) === JSON.stringify({ routes: 'working', jobs: 'working' })
      && mapChosen.cards.length === 8 && chartAgain.chart.writers === 4 && chartAgain.cards[0]?.title === TOP_MAP && chartAgain.crumb === 'Home', JSON.stringify({ mapChosen, chartAgain }));
  const newChart = await home.evaluate(() => {
    const card = document.querySelector('#cards .ovc');
    const chart = structuredClone(window.APOSTIL_EXAMPLE.charts.done);
    window.postMessage({ type: 'chart', chart: { ...chart, state: 'writing' } }, '*');
    return new Promise((done) => setTimeout(() => done({ writers: document.querySelectorAll('#view > .runchart .mr-writer').length, dots: document.querySelectorAll('#view .mr-writer circle').length,
      sameCard: document.querySelector('#cards .ovc') === card, bar: !!document.querySelector('#view > .runbar'), told: window.apostilSent.filter((one) => one.type === 'rendered' && one.kind === 'run').length }), 300));
  });
  check('a new chart that VS Code sends while a run of Home writes draws only the chart in the frame again: the cards stay, and Home tells VS Code that it drew it',
    newChart.writers === 4 && newChart.dots === 0 && newChart.sameCard && !newChart.bar && newChart.told === 1, JSON.stringify(newChart));

  // After a save the time changes once and calmly; the time that VS Code sends every 30 seconds changes the words and the bar, and draws nothing again.
  await home.evaluate(() => window.postMessage({ type: 'data', data: { ...Home.data, mapRun: window.APOSTIL_EXAMPLE.mapRuns.later } }, '*'));
  await home.waitForFunction((count) => window.apostilRendered > count, loading.rendered, { timeout: 5000 }).catch(() => {});
  const rolling = await home.evaluate(() => {
    const time = document.getElementById('runtime');
    return { now: time.querySelector('.rt')?.textContent ?? '', old: time.querySelector('.rt-old')?.textContent ?? '', moves: [...time.children].map((one) => getComputedStyle(one).animationName).join() };
  });
  await home.waitForSelector('#runtime .rt-old', { state: 'detached', timeout: 4000 }).catch(() => {});
  const saved = { ...(await runState()), old: await home.$$eval('#runtime .rt-old', (all) => all.length) };
  await home.evaluate(() => window.postMessage({ type: 'time', time: { minutes: 0, share: 0.97 } }, '*'));
  await home.waitForFunction(() => document.querySelector('#runtime .rt')?.textContent === 'Less than a minute left', null, { timeout: 3000 }).catch(() => {});
  const ticked = { ...(await runState()), number: await home.$eval('#summary .ovp', (el) => el.textContent).catch(() => '') };
  check('after a save the time left changes once and calmly: the old words move up and fade out above the new ones, then only the new ones stay, and the striped minutes of the chart follow; the time that VS Code sends every 30 seconds changes the words, the striped minutes and the number of the bar with nothing drawn again, and under a minute it says "Less than a minute left"',
    rolling.old === loading.time && /^About \d+ min left$/.test(rolling.now) && rolling.now !== rolling.old && rolling.moves === 'rt-in,rt-out' && saved.time === rolling.now && saved.old === 0
      && saved.aheadMinutes === Number(saved.time.match(/\d+/)[0]) && ticked.time === 'Less than a minute left' && ticked.aheadMinutes === 0 && ticked.number === '97%' && ticked.rendered === saved.rendered,
    JSON.stringify({ rolling, saved, ticked }));

  // In full screen during a run: the chart fills the page with the bar and the time, and no cards. When the run ends, the bar and the time go and the page is the normal overview.
  await home.evaluate(() => Overview.choose(true, () => Home.render()));
  await homeSettled();
  const fullRun = await runState();
  await takePicture(home, '84-3-full-screen-during-a-run.png');
  await home.evaluate(() => Overview.choose(false, () => Home.render()));
  await homeSettled();
  await home.evaluate(() => { const { mapRun, ...rest } = Home.data; window.postMessage({ type: 'data', data: rest }, '*'); });
  await home.waitForFunction(() => !Home.data.mapRun && document.querySelectorAll('#cards .ovc').length > 0, null, { timeout: 5000 }).catch(() => {});
  await homeSettled();
  await cardsDrawn();
  const ended = await runState();
  await takePicture(home, '84-4-after-the-run-ended.png');
  check('in full screen during a run the chart shows alone with the time left, and no cards; when the run ends the bar, the time, the states and the chart go, the frame holds the top map again and no card is the top map, every card filled',
    fullRun.cards.length === 0 && fullRun.chart.writers === 4 && fullRun.mapNodes === 0 && !fullRun.bar && fullRun.time !== ''
      && !ended.bar && ended.time === '' && ended.line === '' && ended.chart.writers === 0 && ended.mapNodes === 8 && Object.keys(ended.nodes).length === 0
      && ended.cards.length === 8 && !ended.cards.some((card) => card.title === TOP_MAP) && ended.cards.every((card) => card.state === 'done' && card.content),
    JSON.stringify({ fullRun, ended }));

  await homeAt('');
  const hatchTop = await hatchState('#view');
  await homeAt('?diagram=processes:lib-top/routes');
  const hatchPage = await hatchState('#view');
  await takePicture(home, '84-6-the-processes-of-a-node-with-no-diagram.png');
  check('a node with no diagram of its own is striped with quiet words, and so is its card; a node with a diagram is not; the stripes move while writers work on it; its page of processes has a striped frame and says that it has no diagram yet; each bar shows its share in whole percent',
    hatchTop.routes === 'hatch' && hatchTop.lending === '' && hatchTop.quiet === 'rgb(107, 107, 107)' && /\bhatched\b/.test(hatchTop.routesCard) && !/moving/.test(hatchTop.routesCard) && !/hatched/.test(hatchTop.lendingCard + hatchTop.frame)
      && hatchRun.routes === 'hatch moving' && hatchRun.lending === '' && /\bhatched moving\b/.test(hatchRun.routesCard) && !/hatched/.test(hatchRun.lendingCard)
      && hatchRun.bars.length === 3 && hatchRun.bars.every(([width, number]) => width === number) && hatchRun.bars.map(([, number]) => number).sort().join() === '20%,35%,45%' && hatchTop.bars.length === 0
      && hatchPage.summary === 'Web routes has no diagram yet · the 2 processes that start in its files' && /\bhatched\b/.test(hatchPage.frame) && !/moving/.test(hatchPage.frame),
    JSON.stringify({ hatchTop, hatchRun, hatchPage }));

  // Home's frame while it holds the chart, after the map stood in it: as high as a chart with 12 rows of writers, taller with each row up to 16, and a
  // chart with more rows scrolls up and down inside it; a new chart from VS Code sets its height again; its bottom edge acts as on every frame.
  await homeAt('');
  await home.evaluate(() => { const example = window.APOSTIL_EXAMPLE; window.postMessage({ type: 'data', data: { ...Home.data, mapRun: example.mapRuns.areas, chart: example.charts.live } }, '*'); });
  await home.waitForSelector('#view > .runchart .mr-writer', { timeout: 5000 }).catch(() => {});
  await homeSettled();
  const chartFrameNow = () => home.evaluate(() => {
    const frame = document.getElementById('view');
    const box = frame.querySelector('.runchart');
    const edge = frame.querySelector(':scope > .ove')?.getBoundingClientRect();
    return { frame: Math.round(frame.getBoundingClientRect().height), rows: Number(box?.querySelector('svg[data-rows]')?.dataset.rows), underKey: Math.round(frame.getBoundingClientRect().bottom - box?.querySelector('.mr-key').getBoundingClientRect().bottom),
      upDown: box?.scrollHeight > box?.clientHeight, across: box?.scrollWidth > box?.clientWidth, edge: edge && { x: edge.left + edge.width / 2, y: edge.top + edge.height / 2 } };
  });
  const moreWriters = (count) => home.evaluate((added) => {
    const chart = window.APOSTIL_EXAMPLE.charts.live;
    const one = chart.writers[0];
    window.postMessage({ type: 'chart', chart: { ...chart, writers: [...chart.writers, ...Array.from({ length: added }, (_, at) => ({ ...one, from: one.from + at * 1000, running: true }))] } }, '*');
    return new Promise((done) => setTimeout(done, 300));
  }, count);
  const fitted = await chartFrameNow();
  // A long run (72 min so far, 85 min left): the labels of the time axis do not overlap each other, nor the words at the left of the plot.
  const longAxis = await home.evaluate(() => {
    const chart = window.APOSTIL_EXAMPLE.charts.live;
    window.postMessage({ type: 'chart', chart: { ...chart, now: 72 * 60_000, minutesLeft: 85 } }, '*');
    return new Promise((done) => setTimeout(() => {
      const boxes = [...document.querySelectorAll('#view .mr-tick')].map((tick) => tick.getBoundingClientRect());
      const words = document.querySelector('#view .mr-labels').getBoundingClientRect();
      done({ ticks: boxes.length, overlaps: boxes.slice(1).filter((box, at) => box.left < boxes[at].right + 4).length, intoWords: boxes[0] ? boxes[0].left < words.right : true });
    }, 300));
  });
  check('on a long run the labels of the time axis of the chart overlap no other label and no word at the left of the plot', longAxis.ticks >= 3 && longAxis.overlaps === 0 && !longAxis.intoWords, JSON.stringify(longAxis));
  await moreWriters(10);
  const grown = await chartFrameNow();
  await moreWriters(20);
  const crowded = await chartFrameNow();
  await takePicture(home, '84-5-a-full-chart-scrolls-in-its-frame.png');
  await home.mouse.move(crowded.edge.x, crowded.edge.y);
  await home.mouse.down();
  await home.mouse.move(crowded.edge.x, crowded.edge.y + 100, { steps: 5 });
  await home.mouse.up();
  await home.evaluate(() => Home.render());
  await homeSettled();
  const heldTaller = await chartFrameNow();
  await home.mouse.dblclick(heldTaller.edge.x, heldTaller.edge.y);
  const fitAgain = await chartFrameNow();
  check('while Home\'s frame holds the chart, also after the map stood in it, it is as high as a chart with 12 rows of writers, with the room of the rows that are not there yet under the key; a new chart with 14 rows makes it two rows taller; one with more than 16 rows makes it as high as 16 rows and scrolls up and down inside it, never across; a drag on its bottom edge holds another height when Home draws again, and a double click gives that height back',
    fitted.rows === 4 && Math.abs(fitted.underKey - (24 + 8 * 9)) <= 4 && !fitted.upDown && grown.rows === 14 && grown.frame === fitted.frame + 2 * 9 && !grown.upDown
      && crowded.rows > 16 && crowded.frame === fitted.frame + 4 * 9 && crowded.upDown && !crowded.across && heldTaller.frame === crowded.frame + 100 && fitAgain.frame === crowded.frame,
    JSON.stringify({ fitted, grown, crowded, heldTaller, fitAgain }));

  // Comments on the map of Home: a node and an arrow hold one, as on the change page; a row of the list after a level down lights its node.
  await homeAt('');
  const homeAim = () => home.evaluate(() => [...new Set([...document.querySelectorAll('.aim')].map((el) => el.dataset.rk))]);
  const homeStick = async (spot) => {
    await home.keyboard.press('Meta+Shift+Period');
    await home.mouse.move(spot.x - 3, spot.y - 3);
    await home.mouse.move(spot.x, spot.y, { steps: 2 });
    const outline = await homeAim();
    await home.mouse.click(spot.x, spot.y);
    const opened = await home.waitForSelector('.cbox [data-field="new"]:focus', { timeout: 3000 }).then(() => true, () => false);
    return { outline, where: opened ? await home.$eval('.cbox .where', (el) => el.title) : '' };
  };
  const centreOf = (selector) => home.$eval(selector, (el) => { const box = el.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; });
  const mapSent = () => home.evaluate(() => window.apostilSent.filter((message) => message.type === 'remark').map((message) => message.target));
  const onMapNode = await homeStick(await centreOf(nodeOf('lending')));
  await home.keyboard.type('What lives in lending?');
  await home.keyboard.press('Enter');
  await home.locator('.cbox.card .cth .msg.mine', { hasText: 'What lives in lending?' }).waitFor({ timeout: 3000 }).catch(() => {});
  const nodeCard = await home.locator('.cbox.card .cth .msg.mine', { hasText: 'What lives in lending?' }).count(); // the card stays open on its thread
  const nodeCircle = await home.$$eval(`${nodeOf('lending')} .cb`, (all) => all.length);
  await takePicture(home, '52-comment-on-a-node-of-the-map.png');
  await home.keyboard.press('Escape');
  const nodeTarget = (await mapSent()).at(-1);
  const arrowSpot = await home.evaluate(() => {
    const hit = document.querySelector('#view path.hit');
    const point = hit.getPointAtLength(hit.getTotalLength() / 2);
    const m = hit.getScreenCTM();
    return { x: point.x * m.a + point.y * m.c + m.e, y: point.x * m.b + point.y * m.d + m.f, rk: hit.dataset.rk };
  });
  const onMapArrow = await homeStick(arrowSpot);
  await home.keyboard.type('Why this arrow?');
  await home.keyboard.press('Enter');
  await home.waitForFunction(() => window.apostilSent.some((message) => message.type === 'remark' && message.target.kind === 'edge'), null, { timeout: 3000 }).catch(() => {});
  const arrowTarget = (await mapSent()).at(-1);
  await home.keyboard.press('Escape');
  check('under the comment pointer a node and an arrow of the map have the outline, a click opens the card that names them, and Enter saves the comment: the card on its thread and a mark on the node, an arrow named by its two ends',
    onMapNode.outline.join() === 'node:lib-top:lending' && /^Node "Lending", diagram "The library app and its parts"$/.test(onMapNode.where) && nodeCard === 1 && nodeCircle === 1 && nodeTarget?.node === 'lending'
      && onMapArrow.outline.join() === arrowSpot.rk && /^Arrow "/.test(onMapArrow.where) && arrowTarget?.kind === 'edge' && arrowTarget.diagram === 'lib-top', JSON.stringify({ onMapNode, nodeCard, nodeCircle, nodeTarget, onMapArrow, arrowTarget }));

  // In a low tab Home scrolls: the card of a comment on the whole map scrolls with the page, out of view too, and after a drag of its head it keeps its new place on the page.
  const low = await newPage({ viewport: { width: 1400, height: 500 } });
  low.on('pageerror', (error) => errors.push(error.message));
  low.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await low.goto(`file://${homeFile}`);
  await low.waitForFunction(() => (window.apostilRendered ?? 0) >= 1, null, { timeout: 15000 });
  const lowView = await low.$eval('#view', (el) => el.getBoundingClientRect().toJSON());
  await low.mouse.move(lowView.left + 12, lowView.top + 12);
  await low.keyboard.press('Meta+Shift+Period');
  await low.keyboard.press('Enter');
  await low.waitForSelector('.cbox [data-field="new"]:focus', { timeout: 3000 }).catch(() => {});
  const lowCard = () => low.evaluate(() => { const box = document.querySelector('.cbox.card')?.getBoundingClientRect(); return { left: box?.left, top: box?.top, page: scrollY }; });
  /** Scrolls the page by `by` px and waits until the card moved as far; returns how far the page and the card moved. */
  const scrollCard = async (by) => {
    const was = await lowCard();
    await low.evaluate((y) => scrollBy(0, y), by);
    await low.waitForFunction(([top, y]) => Math.abs(document.querySelector('.cbox.card').getBoundingClientRect().top - top + y) <= 2, [was.top, by], { timeout: 3000 }).catch(() => {});
    const now = await lowCard();
    return { page: now.page - was.page, card: Math.round(now.top - was.top) };
  };
  const scrolls = [await scrollCard(300), await scrollCard(-300)];
  const beforeDrag = await lowCard();
  const lowHead = await low.$eval('.cbox.card .ch', (el) => { const box = el.getBoundingClientRect(); return { x: box.left + 20, y: box.top + box.height / 2 }; });
  await low.mouse.move(lowHead.x, lowHead.y);
  await low.mouse.down();
  await low.mouse.move(lowHead.x + 60, lowHead.y + 40, { steps: 4 });
  await low.mouse.up();
  const afterDrag = await lowCard();
  const dragged = [Math.round(afterDrag.left - beforeDrag.left), Math.round(afterDrag.top - beforeDrag.top)];
  scrolls.push(await scrollCard(300));
  check('the card of a comment stays with its place on the page: a scroll of 300 px moves it 300 px with the page, out of view and back, and after a drag of its head the next scroll moves it with the page too',
    scrolls.every((one, at) => one.page === [300, -300, 300][at] && Math.abs(one.card + one.page) <= 2) && dragged.join() === '60,40', JSON.stringify({ scrolls, dragged }));

  // The wheel over a short card scrolls the page; over a card too long for the tab it scrolls the threads of the card, over its box too, and the page stays.
  await scrollCard(-300);
  const shortHead = await low.$eval('.cbox.card .ch', (el) => { const box = el.getBoundingClientRect(); return { x: box.left + 20, y: box.top + box.height / 2 }; });
  await low.mouse.move(shortHead.x, shortHead.y);
  await low.mouse.wheel(0, 100);
  await low.waitForFunction(() => scrollY === 100, null, { timeout: 3000 }).catch(() => {});
  const shortWheel = await low.evaluate(() => scrollY);
  await low.keyboard.press('Escape');
  await low.waitForSelector('.cbox', { state: 'detached', timeout: 3000 }).catch(() => {});
  await low.evaluate(() => {
    scrollTo(0, 0);
    const target = { kind: 'node', diagram: 'lib-top', node: 'lending', label: 'Node "Lending", diagram "The library app and its parts"' };
    const long = { id: 501, target, text: 'What does lending hold?', createdAt: new Date().toISOString(), state: 'done', answer: 'One paragraph of a long answer.\n\n'.repeat(40), answeredAt: new Date().toISOString() };
    window.postMessage({ type: 'data', data: { ...Home.data, remarks: [...Home.data.remarks, long] } }, '*');
  });
  await low.click(`${nodeOf('lending')} .cb`, { timeout: 3000 }).catch(() => {});
  await low.waitForSelector('.cbox.card .cthreads .msg.agent', { timeout: 3000 }).catch(() => {});
  await low.evaluate(() => new Promise((done) => { addEventListener('scroll', done, { once: true }); scrollBy(0, 100); }));
  const longCard = () => low.evaluate(() => {
    const [card, threads, box] = ['.cbox.card', '.cbox.card .cthreads', '.cbox.card .cbx'].map((selector) => document.querySelector(selector));
    if (!threads) return {};
    const [own, field] = [threads, box].map((el) => el.getBoundingClientRect());
    const [top, bottom] = [Math.max(own.top, 0), Math.min(own.bottom, innerHeight)]; // the part of the threads in view
    return { height: Math.round(card.offsetHeight), scrolled: threads.scrollTop, room: threads.scrollHeight - threads.clientHeight, page: scrollY,
      overBox: { x: field.left + field.width / 2, y: field.top + field.height / 2 }, overThreads: { x: own.left + own.width / 2, y: (top + bottom) / 2 } };
  });
  const wheelOver = async (spot, was) => {
    await low.mouse.move(spot.x, spot.y);
    await low.mouse.wheel(0, 200);
    await low.waitForFunction((from) => document.querySelector('.cbox.card .cthreads')?.scrollTop > from, was, { timeout: 3000 }).catch(() => {});
    return longCard();
  };
  const longAtStart = await longCard();
  const wheeledOverBox = await wheelOver(longAtStart.overBox ?? { x: 0, y: 0 }, 0);
  const wheeledOverThreads = await wheelOver(wheeledOverBox.overThreads ?? { x: 0, y: 0 }, wheeledOverBox.scrolled);
  await low.close();
  check('the wheel over a short card scrolls the page; a card too long for the tab fits in it, and the wheel over it scrolls its threads, over its box too, while the page under it stays',
    shortWheel === 100 && longAtStart.height <= 500 - 16 && longAtStart.room > 0 && longAtStart.page === 100 && wheeledOverBox.scrolled > 0 && wheeledOverThreads.scrolled > wheeledOverBox.scrolled
      && wheeledOverBox.page === 100 && wheeledOverThreads.page === 100, JSON.stringify({ shortWheel, longAtStart, wheeledOverBox, wheeledOverThreads }));

  // ✓ on a card: the card and the mark of its thread shrink and fade. New data from VS Code where only the comments changed draws no new diagram.
  await home.evaluate(() => { window.keptRemarks = Home.data.remarks.map((remark) => ({ ...remark })); });
  await home.click(`${nodeOf('lending')} .cb`).catch(() => {});
  await home.locator('.cbox.card [data-resolve]').click({ timeout: 3000 }).catch(() => {});
  const leaving = await home.evaluate(() => ({ card: document.querySelectorAll('.cbox.leaving').length, open: document.querySelectorAll('.cbox:not(.leaving)').length }));
  await home.waitForTimeout(500);
  const leftGone = await home.evaluate(() => document.querySelectorAll('.cbox, .cb.leaving').length);
  const quietData = await home.evaluate(async () => {
    const svg = document.querySelector('#view svg');
    const drawn = window.apostilRendered;
    const remarks = Home.data.remarks.map((remark) => ({ ...remark, state: 'closed' }));
    const before = document.querySelectorAll('#view .cb').length;
    window.postMessage({ type: 'data', data: { ...Home.data, remarks } }, '*');
    await new Promise((done) => setTimeout(done, 150));
    const after = { same: document.querySelector('#view svg') === svg, drawn: window.apostilRendered - drawn, before, marks: document.querySelectorAll('#view .cb').length };
    window.postMessage({ type: 'data', data: { ...Home.data, remarks: window.keptRemarks } }, '*'); // the threads open again for the checks after this one
    await new Promise((done) => setTimeout(done, 150));
    return after;
  });
  check('✓ on the card of a comment on the map: the card and its mark shrink and fade, then go; new data where only the comments changed draws no new diagram, so nothing blinks, and the marks follow',
    leaving.card === 1 && leaving.open === 0 && leftGone === 0 && quietData.same && quietData.drawn === 0 && quietData.before > 0 && quietData.marks === 0, JSON.stringify({ leaving, leftGone, quietData }));
  await home.mouse.move(2, 2);
  await into('lending');
  await homeSettled();
  const lowerCrumb = await crumbOf();
  await home.click('[data-comments]');
  await home.locator('.cml .cmr[data-row]', { hasText: 'What lives in lending?' }).click();
  await home.waitForSelector('.paper .flash', { timeout: 3000 }).catch(() => {});
  const cardLit = await home.evaluate(() => ({ flashed: [...new Set([...document.querySelectorAll('.paper .flash')].map((el) => el.dataset.rk))], crumb: document.getElementById('crumb').textContent, card: document.querySelector('.cbox.card .cth .msg.mine')?.textContent }));
  await home.keyboard.press('Escape');
  await homeAt('?path=src/library/desk/');
  await home.keyboard.press('Meta+Shift+Period');
  const graphsPicking = await home.evaluate(() => document.body.classList.contains('picking'));
  check('a click on the row of a node in the list of the comments after one level down goes back to the top map, lights that node and opens its card, and the path ends at Home; the small panels of the graphs page hold no comment: the comment key does nothing there',
    lowerCrumb === 'Home›Lending: holds, requests and mails' && cardLit.flashed.join() === 'node:lib-top:lending' && cardLit.crumb === 'Home' && cardLit.card === 'What lives in lending?' && !graphsPicking, JSON.stringify({ lowerCrumb, cardLit, graphsPicking }));

  // The answer of a run names code, a node of its diagram and another diagram, each a quiet link: the code opens at its lines, the node lights, the diagram opens.
  await homeAt('?diagram=lib-lending');
  await home.click(`${nodeOf('service')} .cb`).catch(() => {});
  await home.mouse.move(2, 2);
  const answerLink = (text) => home.locator('.cbox.card .msg.agent .ref', { hasText: text });
  const links = await home.$$eval('.cbox.card .msg.agent .ref', (all) => all.map((el) => `${el.textContent} ${getComputedStyle(el).color}`)).catch(() => []);
  await answerLink('hold_service.py').click({ timeout: 3000 }).catch(() => {});
  const codeSent = await home.evaluate(() => window.apostilSent.at(-1));
  await answerLink('Hold models').click({ timeout: 3000 }).catch(() => {});
  await home.waitForSelector('.paper .flash', { timeout: 3000 }).catch(() => {});
  const nodeLit = await home.evaluate(() => ({ flashed: [...new Set([...document.querySelectorAll('.paper .flash')].map((el) => el.dataset.rk))].join(), card: !!document.querySelector('.cbox.card') }));
  await answerLink('The tables of holds').click({ timeout: 3000 }).catch(() => {});
  await home.waitForFunction(() => Home.at === 'lib-tables', null, { timeout: 3000 }).catch(() => {});
  const toDiagram = await home.evaluate(() => ({ at: Home.at, crumb: document.getElementById('crumb').textContent, card: !!document.querySelector('.cbox.card') }));
  check('in the answer of a run the code, a node of its diagram and another diagram are links in the teal ink: the code asks VS Code to open its file at those lines, the node lights and the card stays, and the diagram opens as a step',
    links.join() === ['src/library/lending/hold_service.py:86-117', 'Hold models', 'The tables of holds'].map((text) => `${text} rgb(11, 95, 88)`).join()
      && JSON.stringify(codeSent) === JSON.stringify({ type: 'openFile', path: 'src/library/lending/hold_service.py', line: 86, lines: [86, 117] })
      && nodeLit.flashed === 'node:lib-lending:models' && nodeLit.card && toDiagram.at === 'lib-tables' && /›The tables of holds$/.test(toDiagram.crumb) && !toDiagram.card,
    JSON.stringify({ links, codeSent, nodeLit, toDiagram }));

  const repoWords = (view) => view.evaluate(() => [...document.querySelectorAll('#tabs .drepo')].map((el) => el.textContent));
  // A diagram of a part that draws on a repo diagram ("of") links to it: the same diagram on Home, with nothing of the change painted on it.
  const partView = (view) => `file://${pageFile}?go=${encodeURIComponent(JSON.stringify({ level: 'part', ...view }))}`;
  const painted = () => home.evaluate(() => document.querySelectorAll('#view tspan.sg.p, #view tspan.sg.m, #view tspan.was, #view g.node.lit').length
    + [...document.querySelectorAll('#view text.tc')].filter((el) => el.textContent.trim()).length);
  await home.goto(partView({ part: 'tables', diagram: 'hold-schema' }));
  await homeDrawn();
  const ofPart = { link: await home.textContent('#tabs .home-link').catch(() => ''), painted: await painted() };
  await takePicture(home, 'change-diagram-on-home-link.png');
  await home.click('#tabs .home-link');
  await home.waitForURL(/home\.html/, { timeout: 5000 }).catch(() => {});
  await homeDrawn();
  const onHomeNow = { at: await home.evaluate(() => Home.at), crumb: await crumbOf(), tables: await home.evaluate(() => document.querySelectorAll('#view g.node').length), painted: await painted() };
  await takePicture(home, 'repo-diagram-on-home.png');
  check('a diagram of a part that draws on a repo diagram has "on Home", which shows that diagram on Home with nothing of the change painted on it',
    ofPart.link === 'on Home' && ofPart.painted > 0 && onHomeNow.at === 'lib-reservations' && /›The tables of reservations$/.test(onHomeNow.crumb) && onHomeNow.tables === 5 && onHomeNow.painted === 0,
    JSON.stringify({ ofPart, onHomeNow }));
  await home.goto(partView({ part: 'hold-service', diagram: 'offer-flow' }));
  await homeDrawn();
  const isNew = { words: await repoWords(home), link: await home.$('#tabs .home-link') };
  check('a diagram of code that is all new says "New in this change" and has no link to Home',
    isNew.words.join() === 'New in this change' && !isNew.link, JSON.stringify({ isNew: isNew.words }));

  // A node with two diagrams of its own and three diagrams of one function or file: its card has a tab for each diagram, which draws that diagram and
  // takes the click of the card; a count under it opens the graphs page of the node.
  const twoDiagrams = async () => {
    await homeAt('');
    const made = await home.evaluate(async () => {
      const top = diagramOf(Home.data.map.top);
      const key = Object.keys(top.nodes).find((one) => top.nodes[one].down && Home.data.map.diagrams.some((other) => other.id === top.nodes[one].down));
      const other = Home.data.map.diagrams.find((one) => one.parent === Home.data.map.top && one.id !== top.nodes[key].down);
      Object.assign(top.nodes[key], { downs: [top.nodes[key].down, other.id], small: 3 });
      await Home.render();
      return { key, first: top.nodes[key].down, other: other.id, graphs: top.nodes[key].graphs, at: Home.at };
    });
    await home.waitForSelector(`#cards .ovc[data-node="${made.key}"][data-drawn]`, { timeout: 5000 }).catch(() => {});
    return made;
  };
  const made = await twoDiagrams();
  const tabCard = `#cards .ovc[data-node="${made.key}"]`;
  const tabsOf = () => home.$$eval(`${tabCard} .ovtabs a`, (all) => all.map((tab) => `${tab.textContent}:${tab.getAttribute('aria-selected')}`));
  const tabsFirst = await tabsOf();
  const smallWords = await home.textContent(`${tabCard} .ovm a`).catch(() => '');
  // Each tab stands whole inside its card, under the name of the card and above the drawing.
  const tabsPlaced = await home.$eval(tabCard, (card) => {
    const box = (part) => card.querySelector(part)?.getBoundingClientRect();
    const [whole, name, body] = [card.getBoundingClientRect(), box('.ovh'), box('.ovb')];
    const tabs = [...card.querySelectorAll('.ovtabs a')].map((tab) => ({ rect: tab.getBoundingClientRect().toJSON(), wide: tab.scrollWidth }));
    const out = tabs.find(({ rect, wide }) => !(rect.left >= whole.left && rect.right <= whole.right && rect.top >= name.bottom - 1 && rect.bottom <= body.top + 1 && rect.width >= wide - 1));
    return !tabs.length ? 'no tabs' : out ? { out, card: whole.toJSON(), name: name.bottom, body: body.top } : true;
  });
  await takePicture(home.locator(tabCard), 'card-with-two-diagrams.png');
  await home.click(`${tabCard} .ovtabs a[data-tab="1"]`);
  await home.waitForSelector(`${tabCard}[data-drawn]`, { timeout: 5000 }).catch(() => {});
  const tabsThen = await tabsOf();
  const tabStayed = await home.evaluate(() => Home.at);
  await home.click(`${tabCard} .ovh`);
  await homeSettled();
  const tabWent = await home.evaluate(() => Home.at);
  await twoDiagrams();
  await home.click(`${tabCard} .ovm a`);
  await home.waitForURL(/path=/, { timeout: 5000 }).catch(() => {});
  const smallWent = decodeURIComponent(new URL(home.url()).searchParams.get('path') ?? '');
  check('a node with two diagrams of its own has a tab for each on its card, whole between the name of the card and its drawing: the second tab draws the second diagram and its card then goes into it; a node with diagrams of one function or file counts them under its card, and the count opens the graphs page of the node',
    tabsPlaced === true && tabsFirst.length === 2 && /:true$/.test(tabsFirst[0]) && /:false$/.test(tabsFirst[1]) && /:false$/.test(tabsThen[0]) && /:true$/.test(tabsThen[1])
      && tabStayed === made.at && tabWent === made.other && smallWords === '+3 diagrams of functions and files' && smallWent === made.graphs,
    JSON.stringify({ made, tabsPlaced, tabsFirst, tabsThen, tabStayed, tabWent, smallWords, smallWent }));
  await home.close();
} catch (error) {
  check('the checks ran to the end', false, error.message.split('\n').slice(0, 14).join(' / '));
}
await finish();
