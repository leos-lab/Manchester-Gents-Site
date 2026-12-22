// Where focus goes when Escape closes one of chat's panels (chat info, new
// chat, new group, Message info), apart from React so it can be tested in
// Node (test/chatFocus.test.mjs).
//
// Escape pressed somewhere outside the panel that has focus (the composer):
// focus stays there. Pressed inside the panel (its heading has focus when
// it opens), or with nothing focused: focus goes back to what opened it.
//   target          the keydown's target
//   panelSelector   matches the panels' own elements
//   doc             the document (its body and root count as nothing focused)
export function focusStaysOnEscape(target, { panelSelector, doc }) {
  if (!target || target === doc.body || target === doc.documentElement) return false;
  return !target.closest?.(panelSelector);
}
