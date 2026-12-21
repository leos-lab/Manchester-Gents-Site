// When a chat screen may mark the chat read. Read receipts mean the chat was
// open and on screen: this screen in front (not under chat info, a profile
// or another tab), the app in front, and connected now (a read is never
// queued to go out later, when the chat may be out of sight). Not while the
// one-time read receipts note is still to show (noteDue): the chat is read
// once the note has been seen and the chat is back in front.
export function canMarkRead({ focused, appState, status, noteDue = false }) {
  return Boolean(focused) && appState === 'active' && status === 'ready' && !noteDue;
}
