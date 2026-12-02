import { requireUser } from "@/server/auth/session";
import { findDeviceCode, normalizeUserCode } from "@/server/services/devices";
import { DeviceApprove, DeviceCodeEntry } from "./device-forms";

export const metadata = { title: "Sign in the desktop app" };

const PLATFORM_LABEL = { windows: "Windows", macos: "macOS", linux: "Linux" } as const;

export default async function DevicePage({ searchParams }: PageProps<"/device">) {
  const { code } = await searchParams;
  const raw = typeof code === "string" ? code : "";
  const normalized = normalizeUserCode(raw);
  const user = await requireUser(normalized ? `/device?code=${normalized}` : "/device");
  const pending = normalized ? await findDeviceCode(normalized) : null;

  if (!pending) {
    return (
      <>
        <h1 className="font-display text-[34px] font-semibold leading-tight">Sign in the desktop app</h1>
        <p className="mb-8 mt-2 text-sm text-muted">
          Enter the code shown in the HourPath app. You&apos;re signed in here as <span className="text-fg">{user.email}</span>.
        </p>
        <DeviceCodeEntry initial={raw} expired={Boolean(raw)} />
      </>
    );
  }

  return (
    <DeviceApprove
      code={pending.user_code}
      deviceName={pending.device_name}
      platform={PLATFORM_LABEL[pending.platform]}
      email={user.email}
    />
  );
}
