// Parts drawn live by a dev server of the repo, in the boxes of a diagram whose look gives them "live" beside a picture. One frame for each page of
// parts lies under the drawing, so the line of a box, its corners, a click and the comment icon stay Apostil's. The page gets the places of the
// parts that show when it posts that it is ready and on each move, with the number of that message, and posts the keys that it drew with the same number; when no newer message went out since,
// those boxes hide their pictures. So while the diagram moves, or when the page does not answer, every box shows its picture. The box takes the
// size of its picture until the page posts the own size of the part; then the diagram draws again with the box at that size, times the "scale" of the look.
'use strict';

const Live = (() => {
  const LEAST = 0.25; // a part shows live when it is drawn at a quarter of its own size or more; a smaller one looks the same as its picture
  const SIZES = new Map(); // a live part (its address) -> its own size, as its page measured it

  /** The own size of a live part, once its page measured it; until then the box has the size of its picture. */
  const sizeOf = (live) => SIZES.get(live);

  /** The theme of the page: VS Code's dark themes, else light. */
  const scheme = () => (document.body.matches('.vscode-dark, .vscode-high-contrast:not(.vscode-high-contrast-light)') ? 'dark' : 'light');
  /**
   * The colour scheme of the frame: the theme of the page when the page of parts takes it ("color-scheme" of its root, which it posts when it is
   * ready), else the one that it takes. A frame whose scheme is not that of its page is drawn opaque, so the stage would not show through.
   */
  const schemeFor = (takes) => {
    const can = String(takes ?? 'normal').split(/\s+/);
    return can.includes(scheme()) ? scheme() : can.includes('dark') && !can.includes('light') ? 'dark' : 'light';
  };

  /** Lays one frame under a drawn diagram for each page of parts that its boxes name ("<page>/<part>"), in place of the frames of a drawing before. */
  function attach(svg, boxes) {
    const stage = svg.parentElement;
    if (!stage) return;
    for (const old of stage.querySelectorAll(':scope > iframe.lk-live')) old.remove();
    if (getComputedStyle(stage).position === 'static') stage.style.position = 'relative';
    const pages = new Map();
    for (const box of boxes) {
      box.g.classList.add('lk-has-live');
      const address = new URL(box.live);
      const page = address.origin + address.pathname.replace(/[^/]*$/, '');
      pages.set(page, [...(pages.get(page) ?? []), { ...box, part: decodeURIComponent(address.pathname.split('/').pop()) }]);
    }
    for (const [page, parts] of pages) frameFor(stage, svg, page, parts);
  }

  function frameFor(stage, svg, page, parts) {
    const origin = new URL(page).origin;
    const frame = document.createElement('iframe');
    frame.className = 'lk-live';
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.src = page;
    stage.prepend(frame);
    const show = (keys = []) => {
      frame.classList.toggle('on', keys.length > 0);
      parts.forEach((part, at) => part.g.classList.toggle('lk-live-on', keys.includes(String(at))));
    };
    let sent = 0; // the number of the newest message to the page
    const moves = new MutationObserver(() => send());
    const sizes = new ResizeObserver(() => send()); // a drawing in a panel or a card takes another size with the same viewBox
    const stop = () => {
      moves.disconnect();
      sizes.disconnect();
      removeEventListener('message', heard);
      document.removeEventListener('apostil-focus', send);
    };
    const send = () => {
      if (!frame.isConnected) return stop();
      show();
      sent += 1;
      const card = frame.getBoundingClientRect();
      const shown = [];
      parts.forEach((part, at) => {
        const box = part.g.querySelector('image')?.getBoundingClientRect();
        if (!box || (part.g.closest('.stage.focus') && !part.g.classList.contains('tied'))) return; // a faint box under the focus shows its faint picture
        const scale = box.width / part.own.width;
        const seen = box.right > card.left && box.left < card.right && box.bottom > card.top && box.top < card.bottom;
        if (seen && scale >= LEAST) shown.push({ key: String(at), part: part.part, x: box.left - card.left, y: box.top - card.top, width: part.own.width, height: part.own.height, scale });
      });
      frame.contentWindow?.postMessage({ apostil: 'parts', boxes: shown, at: sent }, origin);
    };
    const heard = (event) => {
      if (!frame.isConnected) return stop();
      if (event.source !== frame.contentWindow || event.origin !== origin) return;
      if (event.data?.apostil === 'ready') { // it listens now: on its first load, and after a reload of the dev server
        frame.dataset.takes = String(event.data.scheme ?? 'normal');
        frame.style.colorScheme = schemeFor(frame.dataset.takes);
        return send();
      }
      if (event.data?.apostil !== 'shown' || event.data.at !== sent || !Array.isArray(event.data.keys)) return;
      show(event.data.keys.map(String));
      let sized = false;
      parts.forEach((part, at) => {
        const size = event.data.sizes?.[String(at)];
        if (!Array.isArray(size) || size.length !== 2 || !size.every((one) => Number.isFinite(one) && one >= 1)) return;
        const [width, height] = size.map(Math.round);
        if (Math.abs(width - part.own.width) <= 1 && Math.abs(height - part.own.height) <= 1) return;
        SIZES.set(part.live, { width, height });
        sized = true;
      });
      if (sized) dispatchEvent(new Event('apostil-live-size')); // the page draws the diagram again, each box at the size of its part
    };
    addEventListener('message', heard);
    document.addEventListener('apostil-focus', send);
    moves.observe(svg, { attributes: true, attributeFilter: ['viewBox'] });
    sizes.observe(svg);
  }

  // Another theme of VS Code: each frame takes the scheme of its page again.
  new MutationObserver(() => {
    for (const frame of document.querySelectorAll('iframe.lk-live[data-takes]')) frame.style.colorScheme = schemeFor(frame.dataset.takes);
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // A page in a block (blocks.js) may post its height, so that all of it shows.
  addEventListener('message', (event) => {
    if (event.data?.apostil !== 'height' || !Number.isFinite(event.data.height)) return;
    const frame = [...document.querySelectorAll('iframe.bk-live')].find((one) => one.contentWindow === event.source);
    if (frame) frame.style.height = `${Math.min(900, Math.max(40, Math.round(event.data.height)))}px`;
  });

  return { attach, sizeOf };
})();
