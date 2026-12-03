import { LegalPage } from "../legal";

export const metadata = { title: "Privacy policy", alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="December 3, 2026">
      <h2>What we collect</h2>
      <ul>
        <li>Account details: your name, email address, a hashed password and your time zone.</li>
        <li>Work data your workspace enters: clients, projects, tasks, rates, budgets and time entries with their descriptions.</li>
        <li>Security records: hashed IP addresses and browser type for sign-ins, client-link views and sensitive changes, kept in an activity log.</li>
        <li>Optional screenshots, only if your workspace turns them on and only while your timer runs.</li>
        <li>
          Optional, from the Windows and Mac apps only: an activity level for each 10-minute block (a count of key presses and mouse events, never which keys), the names of the apps you
          used, and, if your workspace also allows it, their window titles. Window titles can include the titles of web pages you have open.
        </li>
        <li>For each computer running the desktop app: its name, app version and when it last connected, so you can sign it out from Account settings.</li>
      </ul>
      <h2>What we never collect</h2>
      <p>
        We don&apos;t record what you type, which keys you press, clipboard contents, audio or web addresses. Nothing is recorded while your timer is stopped or paused. We
        don&apos;t use advertising trackers.
      </p>
      <h2>Screenshots, activity and apps</h2>
      <p>
        All of these are off by default and switched on per workspace by its owner or an admin. Everyone in the workspace is notified when the settings change. In the browser, each
        person shares their screen through the browser&apos;s own permission prompt, and the browser shows that sharing is active. The Windows and Mac apps show what they record before they
        start, and take a screenshot of every screen at a random moment in each capture interval the workspace sets.
      </p>
      <p>
        Screenshots are encrypted before storage, visible only to the person captured, workspace admins and, if the workspace allows it, the client whose project was being tracked, and deleted automatically after the workspace&apos;s retention period. If the
        workspace allows it, people can delete any 10-minute block of their own time, which removes its screenshots, activity and app data too. The server checks the workspace settings
        on every upload, so a modified app can&apos;t collect more than the workspace allows.
      </p>
      <h2>Who can see your data</h2>
      <p>
        Your workspace&apos;s owners and admins control it. What each teammate sees depends on their role. Clients only see what a share link was set up to show. A client invited into a workspace sees the time, slots and bills for their own projects; the workspace decides whether that includes screenshots and activity. We use Vercel for hosting
        and Neon for the database, and an email provider to send account emails. We don&apos;t sell personal data.
      </p>
      <h2>Retention and deletion</h2>
      <p>
        Time data is kept until a workspace deletes it. Deleting your account removes your name, email, password, sessions and captures; time you logged in shared workspaces stays with
        those workspaces under &ldquo;Deleted user&rdquo;. Deleting a workspace permanently removes all of its data.
      </p>
      <h2>Your rights</h2>
      <p>You can export your time from Reports, correct your profile in Account settings, and delete your account at any time. For anything else, contact your workspace owner or us.</p>
    </LegalPage>
  );
}
