# Members tab, Admin on Home, and who can be messaged

Agreed with Leo, 2026-12-23. Mock-ups: `documentation/mockups/members-page.html` (2, Explore) and
`documentation/mockups/members-tab-admin.html` (A).

**Why:** the members wall was built, but the app had no tab for it. Its only button was on Profile, and
opened on "gents you've met", so search missed everyone else.

## 1. Members tab (Explore)

- Tabs, the same for everyone: Home, What's on, **Members**, Chats, Profile.
- Search at the top, always over every member. Then a row each, in this order:
  1. **Going to <the next night>**: follows whichever night is next.
  2. **Gents you've met**
  3. **New members** (joined in the last 30 days)

  then **Everyone**, A to Z. "See all" opens that list. A row with nobody in it isn't shown.
- Profile keeps "See all" for gents you've met; searching there covers everyone. "Find a member" opens the tab.

## 2. Admin moves into Home

- A shield beside Home's bell, for admins only, with how many reports and app requests are waiting.
- Admin's screens are in Home's own stack (`/home/admin/…`), so the tab bar, back arrow and swipe all work.
- `/admin/…` paths in notifications already sent, and in the website's and chat server's new ones, still open
  the right screen: the app translates them (`mobile/src/lib/tabRoutes.js`).
- "For the team" on Home and the Admin row on Profile stay.

- **On the door** (app and website) is only there from 7 days before a night starts until 7 days after it ends.
  Before, it was always there and, until the day itself, named the night after the next one.

## 3. People who aren't on the app yet

- **On the app** means they've come in to the new app *or* website: finished or skipped the welcome story
  (`User.whatsNewSeenAt`), or read a chat. No new column. *(Call: the website counts, as it has the same chats.)*
- Until then nobody can start a direct message with them, and they're not in the community chat's member list,
  its count or its @mentions. *(Call: nor can they be added to a group, which uses the same people picker.)*
- They still show in Members and on guest lists, and stay in the chats of nights they're going to.
- The chat server enforces it; the website and app hide the buttons.

## Approaches considered

- **Admin:** beside the bell (picked), in Profile (easy to miss), or keep its tab and move Profile (admins would
  get a different tab bar). Six tabs isn't an option: iPhone hides the sixth under "More".
- **Admin's routes:** in Home's stack (picked), a stack nested inside Home (no back arrow of its own), or over the
  tabs (loses the tab bar).
- **On the app:** the welcome mark (picked), a new "last seen" column (a migration on three databases a week before
  launch), or a phone's push token (misses the website and anyone who says no to notifications).

## Release order

Chat server, website, then the app update. No migration. Each works with older versions of the others.
