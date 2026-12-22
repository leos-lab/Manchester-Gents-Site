import { useLocalSearchParams } from 'expo-router';
import { EventDetail } from '../../src/screens/EventDetail';
import { CollapsingPlaceholder, useCollapseIntoSplit } from '../../src/lib/duo';

// The Events list adds pane=events: unfolding an iPhone Duo then moves the
// event back beside the list (src/lib/duo.js).
export default function EventScreen() {
  const { id, pane } = useLocalSearchParams();
  const collapsing = useCollapseIntoSplit({ pane, selection: { id } });
  // Unfolding: it's moving into the pane beside the list, so draw nothing here.
  if (collapsing) return <CollapsingPlaceholder />;
  return <EventDetail id={id} />;
}
