import { Host, Switch } from '@expo/ui';
import { colors } from '../theme';

// A native switch (@expo/ui: SwiftUI on iOS, Compose on Android) with its
// label, in the club's gold, filling the row it's in.
export function NativeSwitch({ label, value, onValueChange, disabled, modifiers }) {
  return (
    // ignoreSafeArea: a host keeps the screen's safe area, so a switch scrolled
    // under the header or tab bar drew itself over the text below it.
    <Host matchContents={{ vertical: true }} ignoreSafeArea="all" colorScheme="dark" seedColor={colors.gold} style={{ alignSelf: 'stretch' }}>
      <Switch label={label} value={value} onValueChange={onValueChange} disabled={disabled} modifiers={modifiers} />
    </Host>
  );
}
