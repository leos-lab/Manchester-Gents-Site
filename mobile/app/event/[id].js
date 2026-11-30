import { useLocalSearchParams } from 'expo-router';
import { EventDetail } from '../../src/screens/EventDetail';
import { useCollapseIntoSplit } from '../../src/lib/duo';

// The Events list adds pane=events: unfolding an iPhone Duo then moves the
// event back beside the list (src/lib/duo.js).
export default function EventScreen() {
  const { id, pane } = useLocalSearchParams();
  useCollapseIntoSplit({ pane, selection: { id } });
  return <EventDetail id={id} />;
}
