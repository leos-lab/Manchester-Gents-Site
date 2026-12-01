// A chat message's actions. On iOS (MessageMenu.ios.js) a native context
// menu lifts the bubble; elsewhere the bubble's long press opens the list of
// choices (src/lib/actionSheet.js), so this just renders the bubble.
export const NATIVE_MESSAGE_MENU = false;

export function MessageMenu({ children }) {
  return children;
}
