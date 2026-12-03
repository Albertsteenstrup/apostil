// The menu of the branch name in the line at the top: the local branches with commits that the main branch does not have.
// A pick opens the change of that branch, or its diffs against its base with no checkout. The main branch, first, opens Home.
'use strict';

const BranchMenu = (() => {
  // The attributes that make the last step of the line the button of the menu (Trail.show).
  const attrs = 'data-branches role="button" tabindex="0" aria-haspopup="menu"';
  let menu = null;

  const buttonOf = () => document.querySelector('[data-branches]:not([hidden])');

  function close(focusBack = false) {
    if (!menu) return;
    menu.remove();
    menu = null;
    const button = buttonOf();
    button?.setAttribute('aria-expanded', 'false');
    if (focusBack) button?.focus();
  }

  const rowHtml = (row) => `<a class="brow${row.current ? ' on' : ''}" role="menuitem" tabindex="-1" data-branch="${esc(row.name)}">`
    + `<span class="ck">${row.current ? '✓' : ''}</span>`
    + `<span class="nm"><b>${esc(row.name)}</b>${row.current ? '<i class="tg">checked out</i>' : ''}${row.described ? '<i class="tg">described</i>' : ''}</span>`
    + `<span class="meta"><i class="p">+${number(row.added)}</i> <i class="m">−${number(row.removed)}</i> · ${plural(row.files, 'file')} · ${esc(row.age)}</span></a>`;

  async function open(button) {
    close();
    const box = button.getBoundingClientRect();
    const own = html('<div class="brmenu" role="menu"><div class="hd">Reading the branches…</div></div>');
    own.style.left = `${Math.max(8, Math.min(box.left, innerWidth - 438))}px`;
    own.style.top = `${box.bottom + 6}px`;
    document.body.append(own);
    menu = own;
    button.setAttribute('aria-expanded', 'true');
    const { main, rows = [] } = (await askAgain('branches')) ?? {};
    if (menu !== own) return;
    const mainHtml = main ? `<a class="brow" role="menuitem" tabindex="-1" data-home><span class="ck"></span><span class="nm"><b>${esc(main)}</b><i class="tg">base</i></span><span class="meta">Opens Home: the map of the repo</span></a><div class="sep"></div>` : '';
    own.innerHTML = mainHtml + (rows.length
      ? `<div class="hd">Branches with commits that the main branch does not have</div>${rows.map(rowHtml).join('')}<div class="ft">Another branch opens with no checkout</div>`
      : '<div class="hd">No branch has commits that the main branch does not have.</div>');
    (own.querySelector('.brow.on') ?? own.querySelector('.brow'))?.focus();
  }

  function pick(row) {
    close();
    if (row.hasAttribute('data-home')) Trail.open({ tab: 'home', diagram: '', name: 'Home' });
    else tell({ type: 'openBranch', branch: row.dataset.branch });
  }

  document.addEventListener('click', (event) => {
    const row = menu && event.target.closest('.brmenu .brow');
    if (row) return pick(row);
    if (menu?.contains(event.target)) return;
    const button = event.target.closest('[data-branches]');
    if (button && !menu) return open(button);
    close();
  });

  document.addEventListener('keydown', (event) => {
    if (!menu) {
      const button = event.target.closest?.('[data-branches]');
      if (button && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); open(button); }
      return;
    }
    if (event.key === 'Escape') { event.preventDefault(); return close(true); }
    const rows = [...menu.querySelectorAll('.brow')];
    const at = rows.indexOf(document.activeElement);
    const way = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (way && rows.length) { event.preventDefault(); rows[(at + way + rows.length) % rows.length].focus(); }
    if ((event.key === 'Enter' || event.key === ' ') && at >= 0) { event.preventDefault(); pick(rows[at]); }
  });

  return { attrs };
})();
