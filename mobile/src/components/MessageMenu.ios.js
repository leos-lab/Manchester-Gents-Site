import { Host } from '@expo/ui';
import { Button, ContextMenu, Divider, Picker, RNHostView, Text } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  background,
  clipShape,
  contentShape,
  font,
  foregroundStyle,
  frame,
  menuActionDismissBehavior,
  padding,
  pickerStyle,
  shapes,
  tag,
  tint
} from '@expo/ui/swift-ui/modifiers';
import { QUICK_REACTIONS, reactLabel } from '../lib/reactions';
import { colors } from '../theme';

// A chat message's actions as a native iOS context menu (N8): press and hold
// the bubble and it lifts, with the actions under it, as in Messages. The
// same actions as the Android list (src/lib/actionSheet.js).
//   items    [{ key, label, icon (SF Symbol), destructive, onPress }]
//   preview  { text, mine, size }: the lifted bubble (size: the text's, if
//            it isn't the usual), drawn in SwiftUI so it reads
//            the right way up (the chat is an inverted list, which flips
//            each row, and a snapshot of a flipped row can come out flipped)
//   align    where the bubble sits in its row ('flex-start' | 'flex-end')
//   children the bubble itself (a fixed maxWidth, so it can size itself)
//   reactions (optional) { mine, onPick(emoji), onMore() }: the quick
//            reactions at the top of the menu (none on messages you can't
//            react to)
export const NATIVE_MESSAGE_MENU = true;

// How the quick reactions show at the top of the menu:
//   'row'      an inline row of the six (a palette picker, iOS 17 and later;
//              earlier versions list them as menu rows), your own ticked. A
//              palette keeps the menu open after a pick unless it's told not
//              to (menuActionDismissBehavior): one tap reacts and closes it
//   'submenu'  a "React" item that opens the six as a submenu
// The row needs checking on a phone; if it doesn't draw the emojis, switch
// to 'submenu'.
const REACTIONS_IN_MENU = 'row';

const RADIUS = 20;
const PREVIEW_WIDTH = 320;

// The six, then "More emojis…" and, with one of yours, a way to take it off
// (a palette doesn't report a tap on the one already picked).
function ReactionItems({ reactions }) {
  const quick = QUICK_REACTIONS.some((r) => r.emoji === reactions.mine) ? reactions.mine : undefined;
  const more = <Button key="more-emojis" label="More emojis…" systemImage="face.smiling" onPress={reactions.onMore} />;
  const remove = reactions.mine ? (
    <Button key="remove-reaction" label="Remove reaction" systemImage="xmark.circle" onPress={() => reactions.onPick(reactions.mine)} />
  ) : null;
  if (REACTIONS_IN_MENU === 'submenu') {
    return (
      <>
        <ContextMenu>
          <ContextMenu.Items>
            {QUICK_REACTIONS.map(({ emoji }) => (
              <Button
                key={emoji}
                label={emoji}
                systemImage={emoji === reactions.mine ? 'checkmark' : undefined}
                modifiers={[accessibilityLabel(reactLabel(emoji))]}
                onPress={() => reactions.onPick(emoji)}
              />
            ))}
            {more}
          </ContextMenu.Items>
          <ContextMenu.Trigger>
            <Button label="React" systemImage="face.smiling" />
          </ContextMenu.Trigger>
        </ContextMenu>
        {remove}
        <Divider />
      </>
    );
  }
  return (
    <>
      <Picker
        label="React"
        selection={quick}
        onSelectionChange={(emoji) => reactions.onPick(emoji)}
        modifiers={[pickerStyle('palette'), tint(colors.gold), menuActionDismissBehavior('enabled')]}
      >
        {QUICK_REACTIONS.map(({ emoji }) => (
          <Text key={emoji} modifiers={[tag(emoji), accessibilityLabel(reactLabel(emoji))]}>
            {emoji}
          </Text>
        ))}
      </Picker>
      {more}
      {remove}
      <Divider />
    </>
  );
}

export function MessageMenu({ items, preview, align, reactions, children }) {
  if (!items?.length && !reactions) return children;
  return (
    // ignoreSafeArea: a host keeps the screen's safe area, so a bubble passing
    // under the header pushed its content down onto the next one.
    <Host matchContents ignoreSafeArea="all" colorScheme="dark" style={{ alignSelf: align }}>
      <ContextMenu>
        <ContextMenu.Items>
          {reactions ? <ReactionItems reactions={reactions} /> : null}
          {(items || []).map((item) => (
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
                font({ size: preview.size || 16 }),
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
