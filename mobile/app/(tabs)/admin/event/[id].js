import { useLocalSearchParams } from 'expo-router';
import { AdminNight } from '../../../../src/screens/AdminNight';
import { useCollapseIntoSplit } from '../../../../src/lib/duo';

// One night's admin page (src/screens/AdminNight.js). The Nights list adds
// pane=nights: unfolding an iPhone Duo then moves the night back beside the
// list (src/lib/duo.js). ?focus=guests opens it at the guest list.
export default function AdminEventScreen() {
  const { id, pane, focus } = useLocalSearchParams();
  useCollapseIntoSplit({ pane, selection: { id } });
  return <AdminNight id={id} focus={focus} />;
}
