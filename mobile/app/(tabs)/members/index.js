import { NotificationToolbar } from '../../../src/components/NotificationBell';
import { MembersWall } from '../../../src/screens/MembersWall';

// The Members tab: find anyone in the club, or see who's worth a hello.
export default function Members() {
  return (
    <>
      <NotificationToolbar />
      <MembersWall explore />
    </>
  );
}
