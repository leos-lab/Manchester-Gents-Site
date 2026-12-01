import { Host } from '@expo/ui';
import { Button, ContextMenu, RNHostView, Text } from '@expo/ui/swift-ui';
import { background, clipShape, contentShape, font, foregroundStyle, frame, padding, shapes } from '@expo/ui/swift-ui/modifiers';
import { colors } from '../theme';

// A chat message's actions as a native iOS context menu (N8): press and hold
// the bubble and it lifts, with the actions under it, as in Messages. The
// same actions as the Android list (src/lib/actionSheet.js).
//   items    [{ key, label, icon (SF Symbol), destructive, onPress }]
//   preview  { text, mine }: the lifted bubble, drawn in SwiftUI so it reads
//            the right way up (the chat is an inverted list, which flips
//            each row, and a snapshot of a flipped row can come out flipped)
//   align    where the bubble sits in its row ('flex-start' | 'flex-end')
//   children the bubble itself (a fixed maxWidth, so it can size itself)
export const NATIVE_MESSAGE_MENU = true;

const RADIUS = 20;
const PREVIEW_WIDTH = 320;

export function MessageMenu({ items, preview, align, children }) {
  if (!items?.length) return children;
  return (
    // ignoreSafeArea: a host keeps the screen's safe area, so a bubble passing
    // under the header pushed its content down onto the next one.
    <Host matchContents ignoreSafeArea="all" colorScheme="dark" style={{ alignSelf: align }}>
      <ContextMenu>
        <ContextMenu.Items>
          {items.map((item) => (
            <Button key={item.key} label={item.label} systemImage={item.icon} role={item.destructive ? 'destructive' : 'default'} onPress={item.onPress} />
          ))}
        </ContextMenu.Items>
        <ContextMenu.Trigger>
          <RNHostView matchContents modifiers={[contentShape(shapes.roundedRectangle({ cornerRadius: RADIUS }), 'contextMenuPreview')]}>
            {children}
          </RNHostView>
        </ContextMenu.Trigger>
        {preview?.text ? (
          <ContextMenu.Preview>
            <Text
              modifiers={[
                font({ size: 16 }),
                foregroundStyle(preview.mine ? colors.bubbleMineText : colors.text),
                frame({ maxWidth: PREVIEW_WIDTH, alignment: 'leading' }),
                padding({ horizontal: 14, vertical: 9 }),
                background(preview.mine ? colors.bubbleMine : colors.bubbleTheirsSolid),
                clipShape('roundedRectangle', RADIUS)
              ]}
            >
              {preview.text}
            </Text>
          </ContextMenu.Preview>
        ) : null}
      </ContextMenu>
    </Host>
  );
}
