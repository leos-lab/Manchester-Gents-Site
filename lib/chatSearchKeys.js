// The keyboard in the website's search inside a chat
// (components/chat/SearchPanel.js), apart from React so it can be tested in
// Node (test/chatSearchKeys.test.mjs).

export const isMac = (navigator) => /mac|iphone|ipad/i.test(navigator?.userAgentData?.platform || navigator?.platform || '');

// ⌘F on a Mac, Ctrl-F elsewhere (on a Mac, Ctrl-F moves along what's typed).
export function isSearchKey(event, mac) {
  if (String(event.key).toLowerCase() !== 'f' || event.altKey || event.shiftKey) return false;
  return mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

// Where an arrow key goes from `at` (-1: the field, else the result's place)
// with `count` results, or null when it's not for moving between them.
export function arrowTo(key, at, count) {
  if (key === 'ArrowDown') return count ? Math.min(at + 1, count - 1) : null;
  if (key === 'ArrowUp') return at >= 0 ? at - 1 : null;
  return null;
}

// Enter in the field: the newest result, then the one before the last picked.
export function nextResult(results, pickedId) {
  return results[results.findIndex((m) => m.id === pickedId) + 1] || null;
}
