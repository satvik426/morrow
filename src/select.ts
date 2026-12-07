const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const svg = (d: string, cls: string) =>
  `<svg class="${cls}" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const CHEV = svg('m6 9 6 6 6-6', 'chev');
const CHECK = svg('m5 12.5 4.5 4.5L19 7.5', 'chk');

let uid = 0;
let current: (() => void) | null = null;
const paints = new WeakMap<HTMLSelectElement, () => void>();
export const refreshSelects = () => document.querySelectorAll<HTMLSelectElement>('select').forEach(s => paints.get(s)?.());

export function enhance(sel: HTMLSelectElement) {
  const id = ++uid;
  const wrap = document.createElement('span');
  wrap.className = 'sel';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'select';
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  sel.before(wrap);
  wrap.append(btn, sel);
  sel.className = 'sel-native';
  sel.tabIndex = -1;
  sel.setAttribute('aria-hidden', 'true');
  const paint = () => (btn.innerHTML = `<span>${esc(sel.selectedOptions[0]?.text ?? '')}</span>${CHEV}`);
  paints.set(sel, paint);
  paint();

  btn.onclick = () => (btn.getAttribute('aria-expanded') === 'true' ? current?.() : open());
  btn.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      open();
    }
  };

  function open() {
    current?.();
    const m = document.createElement('div');
    m.className = 'menu glass';
    m.setAttribute('role', 'listbox');
    m.tabIndex = -1;
    m.innerHTML = [...sel.options]
      .map((o, i) => `<div class="opt" role="option" id="opt-${id}-${i}" aria-selected="${i === sel.selectedIndex}">${esc(o.text)}${CHECK}</div>`)
      .join('');
    document.body.append(m);
    btn.setAttribute('aria-expanded', 'true');

    const r = btn.getBoundingClientRect(), w = Math.max(r.width, 184), h = m.offsetHeight;
    const below = innerHeight - r.bottom >= h + 16;
    m.style.width = `${w}px`;
    m.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w))}px`;
    m.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - h - 6)}px`;
    m.style.transformOrigin = `${below ? 'top' : 'bottom'} right`;

    const opts = [...m.children] as HTMLElement[];
    let a = sel.selectedIndex;
    const mark = (i: number) => {
      a = (i + opts.length) % opts.length;
      opts.forEach((o, j) => o.classList.toggle('hl', j === a));
      m.setAttribute('aria-activedescendant', opts[a].id);
      opts[a].scrollIntoView({ block: 'nearest' });
    };
    const away = (e: Event) => {
      if (!m.contains(e.target as Node) && !btn.contains(e.target as Node)) close(false);
    };
    const drift = (e: Event) => {
      if (!m.contains(e.target as Node)) close(false);
    };
    function close(refocus = true) {
      current = null;
      document.removeEventListener('pointerdown', away, true);
      removeEventListener('scroll', drift, true);
      removeEventListener('resize', drift);
      btn.setAttribute('aria-expanded', 'false');
      const sp = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--speed')) || 0;
      m.dataset.out = '1';
      setTimeout(() => m.remove(), 140 * sp);
      if (refocus) btn.focus();
    }
    function pick(i: number) {
      sel.selectedIndex = i;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      paint();
      close();
    }
    m.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'ArrowDown') mark(a + 1);
      else if (e.key === 'ArrowUp') mark(a - 1);
      else if (e.key === 'Home') mark(0);
      else if (e.key === 'End') mark(opts.length - 1);
      else if (e.key === 'Enter' || e.key === ' ') pick(a);
      else if (e.key === 'Escape') close();
      else if (e.key === 'Tab') close(false);
      else return;
      e.preventDefault();
    };
    m.onpointermove = e => {
      const i = opts.indexOf((e.target as HTMLElement).closest('.opt') as HTMLElement);
      if (i >= 0 && i !== a) mark(i);
    };
    m.onclick = e => {
      const i = opts.indexOf((e.target as HTMLElement).closest('.opt') as HTMLElement);
      if (i >= 0) pick(i);
    };
    current = close;
    document.addEventListener('pointerdown', away, true);
    addEventListener('scroll', drift, true);
    addEventListener('resize', drift);
    mark(a);
    m.focus({ preventScroll: true });
  }
}
