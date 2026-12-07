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

/** Locks page scroll (works on iOS Safari). Returns a function that unlocks and restores the offset. */
export function lockBodyScroll(doc: Document): () => void {
  const body = doc.body;
  if (!body) {
    return () => undefined;
  }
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
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    body.style.overflow = saved.overflow;
    body.style.position = saved.position;
    body.style.top = saved.top;
    body.style.left = saved.left;
    body.style.right = saved.right;
    body.style.width = saved.width;
    view?.scrollTo(0, scrollY);
  };
}

interface InertSnapshot {
  el: HTMLElement;
  hadInertAttr: boolean;
  hadInertProp: boolean;
  ariaHidden: string | null;
}

/**
 * Marks every sibling of `modal` and of its ancestors (up to `body`) inert and `aria-hidden`.
 * Returns a function that restores the previous state.
 */
export function setBackgroundInert(doc: Document, modal: HTMLElement): () => void {
  const snapshots: InertSnapshot[] = [];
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
      snapshots.push({
        el: child,
        hadInertAttr: child.hasAttribute('inert'),
        hadInertProp: 'inert' in child && Boolean((child as HTMLElement & { inert?: boolean }).inert),
        ariaHidden: child.getAttribute('aria-hidden'),
      });
      child.setAttribute('inert', '');
      if ('inert' in child) {
        (child as HTMLElement & { inert: boolean }).inert = true;
      }
      child.setAttribute('aria-hidden', 'true');
    }
    node = parent;
  }
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    for (const snap of snapshots) {
      if (!snap.hadInertAttr) {
        snap.el.removeAttribute('inert');
      }
      if ('inert' in snap.el) {
        (snap.el as HTMLElement & { inert: boolean }).inert = snap.hadInertProp;
      }
      if (snap.ariaHidden === null) {
        snap.el.removeAttribute('aria-hidden');
      } else {
        snap.el.setAttribute('aria-hidden', snap.ariaHidden);
      }
    }
  };
}
