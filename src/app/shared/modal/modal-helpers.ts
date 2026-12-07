/**
 * Modal helpers shared by overlays that need the same behaviour as the cabin photo lightbox
 * (#57): record the real opener (iOS Safari leaves a tapped button unfocused, so
 * `document.activeElement` is `body`), make the rest of the page inert, and lock scroll in a
 * way that also holds on iOS (`position: fixed` plus the saved scroll offset).
 */

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function interactiveFrom(event: Event): HTMLElement | null {
  const target = event.target;
  if (!(target instanceof Node)) {
    return null;
  }
  const el = target instanceof HTMLElement ? target : target.parentElement;
  if (!el) {
    return null;
  }
  return el.closest<HTMLElement>(FOCUSABLE_SELECTOR) ?? el;
}

export interface OpenerTracker {
  /** The last control that was pressed, if it is still in the document. */
  last(): HTMLElement | null;
  stop(): void;
}

/**
 * Records the pressed control on pointerdown / mousedown / click (capture phase), so a dialog
 * can return focus to it even when the browser never focused it. Targets for which `ignore`
 * returns true (for example the dialog itself) are not recorded.
 */
export function trackOpener(doc: Document, ignore: (el: HTMLElement) => boolean = () => false): OpenerTracker {
  let last: HTMLElement | null = null;
  const remember = (event: Event) => {
    const el = interactiveFrom(event);
    if (el && !ignore(el)) {
      last = el;
    }
  };
  const types = ['pointerdown', 'mousedown', 'click'] as const;
  for (const type of types) {
    doc.addEventListener(type, remember, true);
  }
  return {
    last: () => (last && doc.contains(last) ? last : null),
    stop: () => {
      for (const type of types) {
        doc.removeEventListener(type, remember, true);
      }
      last = null;
    },
  };
}

/** Prefers the pressed control, then `document.activeElement` (unless it is `body`). */
export function resolveOpener(doc: Document, tracker: OpenerTracker | null): HTMLElement | null {
  const pressed = tracker?.last() ?? null;
  if (pressed) {
    return pressed;
  }
  const active = doc.activeElement;
  return active instanceof HTMLElement && active !== doc.body ? active : null;
}

interface ScrollLock {
  count: number;
  unlock: () => void;
}

/** One scroll lock per document: overlapping modals share it (see `lockBodyScroll`). */
const scrollLocks = new WeakMap<Document, ScrollLock>();

/**
 * Locks page scroll (works on iOS Safari). Returns a function that releases this caller's lock.
 *
 * Locks are reference-counted per document: when modals overlap (a dialog opened over the date
 * sheet, or the other way round) the body is locked once, and only the last release restores
 * the previous body styles and the scroll offset, whatever order they are released in. Each
 * returned function is safe to call more than once.
 */
export function lockBodyScroll(doc: Document): () => void {
  const body = doc.body;
  if (!body) {
    return () => undefined;
  }
  let lock = scrollLocks.get(doc);
  if (!lock) {
    lock = { count: 0, unlock: applyBodyScrollLock(doc, body) };
    scrollLocks.set(doc, lock);
  }
  lock.count++;
  const held = lock;
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    held.count--;
    if (held.count === 0) {
      held.unlock();
      if (scrollLocks.get(doc) === held) {
        scrollLocks.delete(doc);
      }
    }
  };
}

function applyBodyScrollLock(doc: Document, body: HTMLElement): () => void {
  const view = doc.defaultView;
  const scrolling = doc.scrollingElement ?? doc.documentElement;
  const scrollY = view?.scrollY ?? scrolling?.scrollTop ?? 0;
  const saved = {
    overflow: body.style.overflow,
    position: body.style.position,
    top: body.style.top,
    left: body.style.left,
    right: body.style.right,
    width: body.style.width,
  };
  body.style.overflow = 'hidden';
  body.style.position = 'fixed';
  body.style.top = `-${scrollY}px`;
  body.style.left = '0';
  body.style.right = '0';
  body.style.width = '100%';
  return () => {
    body.style.overflow = saved.overflow;
    body.style.position = saved.position;
    body.style.top = saved.top;
    body.style.left = saved.left;
    body.style.right = saved.right;
    body.style.width = saved.width;
    view?.scrollTo(0, scrollY);
  };
}

interface InertState {
  /** How many open modals currently hold this element inert. */
  holders: number;
  hadInertAttr: boolean;
  hadInertProp: boolean;
  ariaHidden: string | null;
}

/** Original state of every element currently held inert, shared by overlapping modals. */
const inertStates = new WeakMap<HTMLElement, InertState>();

/**
 * Marks every sibling of `modal` and of its ancestors (up to `body`) inert and `aria-hidden`.
 * Returns a function that releases this caller's hold.
 *
 * Holds are reference-counted per element: an element stays inert until every modal that made it
 * inert has been released (in any order), and only then gets its original `inert` / `aria-hidden`
 * back. Each returned function is safe to call more than once.
 */
export function setBackgroundInert(doc: Document, modal: HTMLElement): () => void {
  const held: HTMLElement[] = [];
  let node: HTMLElement | null = modal;
  while (node && node !== doc.body && node !== doc.documentElement) {
    const parent: HTMLElement | null = node.parentElement;
    if (!parent) {
      break;
    }
    for (const child of Array.from(parent.children)) {
      if (child === node || !(child instanceof HTMLElement)) {
        continue;
      }
      const tag = child.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK') {
        continue;
      }
      let state = inertStates.get(child);
      if (!state) {
        state = {
          holders: 0,
          hadInertAttr: child.hasAttribute('inert'),
          hadInertProp: 'inert' in child && Boolean((child as HTMLElement & { inert?: boolean }).inert),
          ariaHidden: child.getAttribute('aria-hidden'),
        };
        inertStates.set(child, state);
        child.setAttribute('inert', '');
        if ('inert' in child) {
          (child as HTMLElement & { inert: boolean }).inert = true;
        }
        child.setAttribute('aria-hidden', 'true');
      }
      state.holders++;
      held.push(child);
    }
    node = parent;
  }
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    for (const el of held) {
      const state = inertStates.get(el);
      if (!state) {
        continue;
      }
      state.holders--;
      if (state.holders > 0) {
        continue;
      }
      inertStates.delete(el);
      if (!state.hadInertAttr) {
        el.removeAttribute('inert');
      }
      if ('inert' in el) {
        (el as HTMLElement & { inert: boolean }).inert = state.hadInertProp;
      }
      if (state.ariaHidden === null) {
        el.removeAttribute('aria-hidden');
      } else {
        el.setAttribute('aria-hidden', state.ariaHidden);
      }
    }
  };
}
