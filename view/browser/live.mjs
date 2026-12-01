// The browser check of parts drawn live (media/live.js) on the made-up look "?look=live" (view/check-example/look/look-live.json), against a made-up
// dev server on this computer that answers as a page of parts does. A group of view/browser-check.mjs; alone:
//   node view/browser/live.mjs [--pictures] [<folder for pictures>]

import { once } from 'node:events';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { check, errors, finish, openPage, takePicture } from './tools.mjs';

const homeFile = fileURLToPath(new URL('../media/home.html', import.meta.url));
const PORT = 47819;
const LIVE = '#c026d3'; // the colour of a made-up live part: no picture of the example has it
const OWN = 360; // the own width of the made-up part

// The page of parts posts that it is ready, then draws a part of the live colour at each place that it gets, at its scale, and posts the keys that
// it drew, the own size of each part (360 by 210, half of its picture) and the number of the message. The page of one part
// is a box of 140 pixels, and posts its height.
const PARTS = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:transparent}.part{position:absolute;transform-origin:0 0;overflow:hidden}.own{width:360px;height:210px;background:${LIVE}}</style></head><body><script>
addEventListener('message', (event) => {
  if (event.data?.apostil !== 'parts') return;
  document.body.replaceChildren(...event.data.boxes.map((box) => {
    const part = document.createElement('div');
    part.className = 'part';
    part.dataset.key = box.key;
    part.dataset.part = box.part;
    Object.assign(part.style, { left: box.x + 'px', top: box.y + 'px', width: box.width + 'px', height: box.height + 'px', transform: 'scale(' + box.scale + ')' });
    part.innerHTML = '<div class="own"></div>';
    return part;
  }));
  const sizes = Object.fromEntries([...document.querySelectorAll('.part')].map((part) => [part.dataset.key, [part.firstChild.offsetWidth, part.firstChild.offsetHeight]]));
  requestAnimationFrame(() => parent.postMessage({ apostil: 'shown', keys: event.data.boxes.map((box) => box.key), sizes, at: event.data.at }, '*'));
});
parent.postMessage({ apostil: 'ready', scheme: getComputedStyle(document.documentElement).colorScheme }, '*');
</script></body></html>`;
const ONE = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}div{width:300px;height:140px;background:${LIVE}}</style></head><body><div></div><script>parent.postMessage({ apostil: 'height', height: document.body.scrollHeight }, '*');</script></body></html>`;
const server = http.createServer((request, response) => {
  const page = { '/parts/': PARTS, '/parts/holds-panel': ONE }[new URL(request.url, 'http://localhost').pathname];
  response.writeHead(page ? 200 : 404, { 'content-type': 'text/html' }).end(page ?? '');
}).listen(PORT);
await once(server, 'listening');

const node = '#view :is(g.node, g.image-shape)[id*="flowchart-writing-"]';
const drawn = (page) => page.waitForFunction(() => (window.apostilRendered ?? 0) >= 1, null, { timeout: 15000 });
const liveOn = (page) => page.waitForFunction(() => document.querySelector('iframe.lk-live.on'), null, { timeout: 10000 });
/** The colour of the page at a point, read from a picture of it. */
const colorAt = async (page, x, y) => {
  const shot = (await page.screenshot({ clip: { x: x - 1, y: y - 1, width: 3, height: 3 } })).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const draw = canvas.getContext('2d');
    draw.drawImage(image, 0, 0);
    const [r, g, b] = draw.getImageData(Math.floor(image.width / 2), Math.floor(image.height / 2), 1, 1).data;
    return `#${[r, g, b].map((one) => one.toString(16).padStart(2, '0')).join('')}`;
  }, shot);
};
/** The box of the node, its picture and the part that the page of parts drew for it, each in the space of the frame. */
const state = (page) => page.evaluate((at) => {
  const g = document.querySelector(at);
  const image = g.querySelector('image');
  const frame = document.querySelector('iframe.lk-live');
  const [box, card] = [image.getBoundingClientRect(), frame.getBoundingClientRect()];
  const children = [...frame.parentElement.children];
  return {
    under: children.indexOf(frame) < children.findIndex((one) => one.tagName === 'svg'), on: frame.classList.contains('on'), live: g.classList.contains('lk-live-on'), scheme: frame.style.colorScheme,
    picture: getComputedStyle(image).opacity, line: !!g.querySelector('.lk-frame'), box: [box.left - card.left, box.top - card.top, box.width, box.height],
    middle: [box.left + box.width / 2, box.top + box.height / 2], scale: box.width / image.width.baseVal.value, size: [image.width.baseVal.value, image.height.baseVal.value],
  };
}, node);
const drewn = (page) => page.frames().find((one) => one.url() === `http://localhost:${PORT}/parts/`).evaluate(() => [...document.querySelectorAll('.part')].map((part) => {
  const box = part.getBoundingClientRect();
  return { part: part.dataset.part, box: [box.left, box.top, box.width, box.height] };
}));
const fits = (a, b) => a.every((value, at) => Math.abs(value - b[at]) <= 1);
const zoom = async (page, deltaY) => { await page.keyboard.down('Meta'); await page.mouse.wheel(0, deltaY); await page.keyboard.up('Meta'); };

try {
  // At 1x always: Playwright's emulated 2x gives a frame of another origin half its viewport, so it paints only its top half; a real 2x screen does not.
  const page = await openPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`file://${homeFile}?look=live`);
  await drawn(page);
  // The box takes the own size of the part times the scale of the look (0.5) when the page posts it: the diagram draws once more.
  await page.waitForFunction((at) => document.querySelector('iframe.lk-live.on') && document.querySelector(`${at} image`)?.width.baseVal.value === 180, node, { timeout: 10000 });

  // At rest: one frame under the drawing, the part drawn live over the place of its picture, which hides; the line of its rule stays over it.
  const rest = await state(page);
  const parts = await drewn(page);
  let color = '';
  for (let tries = 0; tries < 30 && color !== LIVE; tries += 1) color = await colorAt(page, ...rest.middle); // the frame paints in a process of its own, a little later
  await takePicture(page, '700-live-part-in-its-box.png');
  check('a node whose look gives it a live part: one frame lies under the drawing in the colour scheme of its page, which draws the part in its box; the box takes half the own size of the part, the picture hides, the line of the rule stays, and the part shows through the drawing',
    rest.under && rest.on && rest.size.join() === '180,105' && rest.live && rest.scheme === 'light' && rest.picture === '0' && rest.line && parts.length === 1 && parts[0].part === 'holds-panel' && fits(parts[0].box, rest.box) && color === LIVE,
    JSON.stringify({ rest, parts, color }));

  // A zoom shows the pictures while it moves, then the part live again at its new place.
  await page.mouse.move(...rest.middle);
  // The zoom and the read in one task: the pictures show in the same task as the move, before the page can answer.
  const moving = await page.evaluate(async ([at, x, y]) => {
    document.querySelector('#view').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, metaKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    await Promise.resolve();
    const g = document.querySelector(at);
    return { on: document.querySelector('iframe.lk-live').classList.contains('on'), live: g.classList.contains('lk-live-on'), picture: getComputedStyle(g.querySelector('image')).opacity };
  }, [node, ...rest.middle]);
  await liveOn(page);
  const after = await state(page);
  const moved = await drewn(page);
  check('while the diagram moves every box shows its picture and the frame hides; at rest the part shows live again at its new size and place',
    !moving.on && !moving.live && moving.picture === '1' && after.live && after.scale > rest.scale && fits(moved[0].box, after.box), JSON.stringify({ moving, after, moved }));

  // Drawn at less than a quarter of its own size, the part stays a picture; a fit of the whole diagram brings it back.
  for (let step = 0; step < 6; step += 1) await zoom(page, 400);
  await page.waitForTimeout(600);
  const small = await state(page);
  await page.evaluate(() => document.querySelector('#view').surface.fit(true));
  await liveOn(page);
  const back = await state(page);
  check('a part drawn at less than a quarter of its own size stays a picture, and the frame shows nothing; a fit of the diagram shows it live again',
    small.box[2] / OWN < 0.25 && !small.on && !small.live && small.picture === '1' && back.live, JSON.stringify({ small, back }));

  // The comment icon on a live part comments on its node, as on a picture.
  const label = await page.$eval(node, (g) => g.textContent.trim());
  await page.keyboard.press('Meta+Shift+Period');
  await page.mouse.click(...back.middle);
  await page.waitForSelector('.cbox [data-field="new"]:focus', { timeout: 3000 });
  const where = await page.$eval('.cbox.card .ch .where', (el) => el.title || el.textContent);
  await takePicture(page, '701-live-part-comment.png');
  check('a click of the comment icon on a live part opens a comment on its node', where.includes(label), JSON.stringify({ where, label }));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.cbox', { state: 'detached', timeout: 3000 }).catch(() => {});

  // The window of the node: the picture before at the left, the part live now at the right, as tall as its page says; the comment icon goes over it.
  await page.mouse.move(5, 5);
  await page.mouse.move(...back.middle, { steps: 4 });
  await page.waitForFunction(() => document.querySelector('.win iframe.bk-live')?.style.height === '140px', null, { timeout: 8000 });
  const shown = await page.evaluate(() => {
    const [left, right] = [...document.querySelector('.win .block-row .bk-cols').children];
    return { before: !!left.querySelector('img.bk-image'), now: right.querySelector('iframe.bk-live')?.getAttribute('src'), side: left.getBoundingClientRect().right <= right.getBoundingClientRect().left + 1 };
  });
  await takePicture(page, '702-live-part-window.png');
  const pointer = await page.evaluate(() => { document.body.classList.add('picking'); const one = getComputedStyle(document.querySelector('.win iframe.bk-live')).pointerEvents; document.body.classList.remove('picking'); return one; });
  check('the window of a live part shows the picture before at the left and the part live now at the right, as tall as its page posts; with the comment icon on, the live page takes no pointer',
    shown.before && shown.now === `http://localhost:${PORT}/parts/holds-panel` && shown.side && pointer === 'none', JSON.stringify({ shown, pointer }));

  // A focus on another box: the live part shows its faint picture; when the focus ends, the part shows live again.
  await page.mouse.move(5, 5);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.win', { state: 'detached', timeout: 3000 }).catch(() => {});
  await page.locator('#view g.node:not([id*="flowchart-writing-"])').first().click();
  await page.mouse.move(5, 5);
  await page.waitForFunction((at) => !document.querySelector(at).classList.contains('lk-live-on'), node, { timeout: 5000 }).catch(() => {});
  const faint = await state(page);
  await page.keyboard.press('Escape');
  await liveOn(page);
  const lit = await state(page);
  check('a focus on another box shows the faint picture of the live part, and the end of the focus shows it live again',
    !faint.live && faint.picture === '1' && lit.live, JSON.stringify({ faint, lit }));

  // A message that the page of parts posts reaches no listener of Apostil: its "new data" does not replace the data of Home.
  await page.evaluate(() => { window.keptData = Home.data; });
  await page.frames().find((one) => one.url() === `http://localhost:${PORT}/parts/`).evaluate(() => parent.postMessage({ type: 'data', data: { diagrams: [] } }, '*'));
  await page.waitForTimeout(300);
  check('new data that the page of parts posts does not change Home', await page.evaluate(() => Home.data === window.keptData));

  // With no dev server the boxes keep their pictures, and nothing fails.
  server.closeAllConnections();
  server.close();
  await page.reload();
  await drawn(page);
  await page.waitForTimeout(1500);
  const off = await state(page);
  check('with no dev server the box keeps its picture and the frame stays clear', !off.on && !off.live && off.picture === '1', JSON.stringify(off));
  await page.close();
} catch (error) {
  check(`the checks of live parts ran (${error.message.split('\n')[0]})`, false);
}
server.close();
await finish();
