import { Host, Switch } from '@expo/ui';

// A native switch (@expo/ui: SwiftUI on iOS, Compose on Android) with its
// label, filling the row it's in.
export function NativeSwitch({ label, value, onValueChange, disabled, modifiers }) {
  return (
    <Host matchContents={{ vertical: true }} colorScheme="dark" style={{ alignSelf: 'stretch' }}>
      <Switch label={label} value={value} onValueChange={onValueChange} disabled={disabled} modifiers={modifiers} />
    </Host>
  );
}
