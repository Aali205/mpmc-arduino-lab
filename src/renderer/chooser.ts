/**
 * Full-screen chooser: replaces every drop-down list. The whole window
 * becomes a grid of big choices (with a picture when there is one); the
 * student picks one or closes with ✕ / Escape / a click outside.
 */
import { t } from './i18n';

export interface ChoiceItem<T> {
  value: T;
  label: string;
  /** second line (translation, hint) */
  sub?: string;
  picture?: Element;
  /** CSS colour swatch instead of a picture */
  swatch?: string;
}

export interface ChooserOptions<T> {
  title: string;
  items: ChoiceItem<T>[];
  current?: T;
  /** optional extra header content (tabs, search) and a hook to re-render the grid */
  header?: (rerender: (items: ChoiceItem<T>[]) => void) => HTMLElement;
  /** bigger cards (parts gallery) */
  large?: boolean;
}

let open: HTMLElement | null = null;

export function closeChooser(): void {
  open?.remove();
  open = null;
}

export function choose<T>(opts: ChooserOptions<T>): Promise<T | null> {
  closeChooser();
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'chooser' + (opts.large ? ' large' : '');
    overlay.setAttribute('role', 'dialog');
    const panel = document.createElement('div');
    panel.className = 'chooser-panel';
    const head = document.createElement('div');
    head.className = 'chooser-head';
    const title = document.createElement('h2');
    title.textContent = opts.title;
    const close = document.createElement('button');
    close.className = 'chooser-close';
    close.title = t('cancel');
    close.textContent = '✕';
    head.append(title, close);
    const grid = document.createElement('div');
    grid.className = 'chooser-grid';
    const finish = (v: T | null): void => {
      closeChooser();
      window.removeEventListener('keydown', onKey);
      resolve(v);
    };
    const render = (items: ChoiceItem<T>[]): void => {
      grid.replaceChildren(
        ...items.map((it) => {
          const b = document.createElement('button');
          b.className = 'choice' + (it.value === opts.current ? ' current' : '');
          if (it.picture) {
            const pic = document.createElement('div');
            pic.className = 'choice-pic';
            pic.appendChild(it.picture);
            b.appendChild(pic);
          } else if (it.swatch) {
            const sw = document.createElement('span');
            sw.className = 'choice-swatch';
            sw.style.background = it.swatch;
            b.appendChild(sw);
          }
          const l = document.createElement('span');
          l.className = 'choice-label';
          l.textContent = it.label;
          b.appendChild(l);
          if (it.sub) {
            const s = document.createElement('span');
            s.className = 'choice-sub';
            s.textContent = it.sub;
            b.appendChild(s);
          }
          b.addEventListener('click', () => finish(it.value));
          return b;
        }),
      );
      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'choice-empty';
        empty.textContent = t('noMatches');
        grid.appendChild(empty);
      }
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(null);
      }
    };
    window.addEventListener('keydown', onKey);
    close.addEventListener('click', () => finish(null));
    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) finish(null);
    });
    panel.append(head);
    if (opts.header) panel.append(opts.header(render));
    panel.append(grid);
    overlay.append(panel);
    document.body.appendChild(overlay);
    open = overlay;
    render(opts.items);
    const first = panel.querySelector<HTMLElement>('input, button.choice');
    first?.focus();
  });
}
