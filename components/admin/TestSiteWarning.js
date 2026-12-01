import a from './admin.module.css';

export const TEST_SITE_WARNING = 'Test site: this will notify real members.';

// The line above a send button on dev and UAT (see testSite.js). Renders
// nothing on the live site: pass show={await sendsToRealMembersFromTest()}.
export default function TestSiteWarning({ show, className }) {
  if (!show) return null;
  return (
    <p className={[a.testWarning, className].filter(Boolean).join(' ')} role="note">
      {TEST_SITE_WARNING}
    </p>
  );
}
