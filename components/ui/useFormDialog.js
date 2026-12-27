import { useEffect, useRef } from 'react';

// For a <dialog> with a form in it (ReportButton.module.css is its frame): it's
// open for as long as it's rendered, and stays inside the part of the screen
// the keyboard leaves free (iOS doesn't shrink the page for it), so its buttons
// stay in reach. Returns the ref to give it.
export default function useFormDialog() {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  useEffect(() => {
    const viewport = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!viewport) return undefined;
    const update = () => {
      const dialog = ref.current;
      if (!dialog) return;
      const layoutHeight = document.documentElement.clientHeight;
      const top = Math.max(0, viewport.offsetTop);
      const bottom = Math.max(0, layoutHeight - (viewport.offsetTop + viewport.height));
      dialog.style.setProperty('--vv-top', `${top}px`);
      dialog.style.setProperty('--vv-bottom', `${bottom}px`);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);

  return ref;
}

// When the keyboard opens the dialog shrinks: keep the box being typed in in
// view (after the keyboard has finished sliding up). For its onFocus.
export const keepInView = (e) => {
  const field = e.currentTarget;
  window.setTimeout(() => field.scrollIntoView({ block: 'nearest' }), 300);
};
