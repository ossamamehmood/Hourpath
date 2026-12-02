import { LegalPage } from "../legal";

export const metadata = { title: "Terms of service", alternates: { canonical: "/terms" } };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="December 2, 2026">
      <h2>The service</h2>
      <p>HourPath is a web application for tracking and reporting working time. During early access it&apos;s provided free of charge and features may change.</p>
      <h2>Your account</h2>
      <p>Keep your password private and tell your workspace owner if you think your account has been misused. You&apos;re responsible for activity under your account.</p>
      <h2>Your workspace and data</h2>
      <p>
        Workspace owners own their workspace&apos;s data and decide who can access it. You agree to use HourPath lawfully, including telling people what is tracked and getting any consent
        your local law requires, particularly before enabling screen capture.
      </p>
      <h2>Acceptable use</h2>
      <ul>
        <li>Don&apos;t try to access workspaces, data or links you weren&apos;t given.</li>
        <li>Don&apos;t use HourPath to monitor people secretly or in ways your local law doesn&apos;t allow.</li>
        <li>Don&apos;t overload, probe or disrupt the service.</li>
      </ul>
      <h2>Availability</h2>
      <p>We work to keep HourPath reliable but early access is provided as is, without guarantees of uptime. Export important reports regularly.</p>
      <h2>Pricing changes</h2>
      <p>If paid plans are introduced, workspace owners will be notified at least 60 days before any charge, and nothing is charged without choosing a plan.</p>
      <h2>Ending</h2>
      <p>You can delete your account or workspace at any time. We may suspend accounts that break these terms.</p>
    </LegalPage>
  );
}
