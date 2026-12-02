import { LegalPage } from "../legal";

export const metadata = { title: "Privacy policy", alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="December 2, 2026">
      <h2>What we collect</h2>
      <ul>
        <li>Account details: your name, email address, a hashed password and your time zone.</li>
        <li>Work data your workspace enters: clients, projects, tasks, rates, budgets and time entries with their descriptions.</li>
        <li>Security records: hashed IP addresses and browser type for sign-ins, client-link views and sensitive changes, kept in an activity log.</li>
        <li>Optional screen captures, only if your workspace turns the feature on and you choose to share your screen while your timer runs.</li>
      </ul>
      <h2>What we never collect</h2>
      <p>We don&apos;t record keystrokes, typed text, clipboard contents, audio, browsing history, or the apps you use. We don&apos;t use advertising trackers.</p>
      <h2>Screen captures</h2>
      <p>
        Capture is off by default. When an admin allows it, each person decides whether to share their screen through their browser&apos;s own permission prompt, and the browser shows that
        sharing is active. Still images are taken at the interval the workspace sets, only while that person&apos;s timer is running and not paused. Images are encrypted before storage,
        visible only to the person captured and workspace admins, deleted automatically after the workspace&apos;s retention period, and can be deleted early by the person captured.
      </p>
      <h2>Who can see your data</h2>
      <p>
        Your workspace&apos;s owners and admins control it. What each teammate sees depends on their role. Clients only see what a share link was set up to show. We use Vercel for hosting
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
