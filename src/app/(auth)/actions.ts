"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { runAction, str, type ActionState } from "@/server/actions";
import { email, password, personName, timezone } from "@/lib/validation";
import * as auth from "@/server/services/auth";
import { createSession, destroySession, getSessionUser } from "@/server/auth/session";
import { requestMeta } from "@/server/request";
import { withSystem, withUser } from "@/server/db/context";
import { acceptInvitation, listMyWorkspaces } from "@/server/services/workspace";
import { audit } from "@/server/services/audit";
import { UserError } from "@/server/errors";

/** Only allow same-site relative redirects. */
function safeNext(next: string | undefined) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  return next;
}

async function landingFor(userId: string) {
  const list = await withUser(userId, (tx) => listMyWorkspaces(tx, userId));
  return list.length ? `/app/${list[0].slug}` : "/app/onboarding";
}

export async function signupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = z
      .object({ name: personName, email, password, timezone: timezone.catch("UTC") })
      .parse({ name: str(fd, "name"), email: str(fd, "email"), password: str(fd, "password"), timezone: str(fd, "timezone") ?? "UTC" });
    if (str(fd, "terms") !== "on") throw new UserError("Please accept the terms to continue.", "terms");
    const meta = await requestMeta();
    const { userId } = await auth.signup(input, meta);
    await createSession(userId);
    const invite = str(fd, "invite");
    if (invite) {
      await withSystem((tx) => acceptInvitation(tx, invite, { id: userId, email: input.email }));
    }
    redirect(safeNext(str(fd, "next")) ?? (await landingFor(userId)));
  });
}

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const input = z.object({ email, password: z.string().min(1, "Enter your password.").max(200) }).parse({
      email: str(fd, "email"),
      password: str(fd, "password"),
    });
    const meta = await requestMeta();
    const { userId } = await auth.login(input, meta);
    await createSession(userId);
    redirect(safeNext(str(fd, "next")) ?? (await landingFor(userId)));
  });
}

export async function logoutAction() {
  const user = await getSessionUser();
  if (user) await withSystem((tx) => audit(tx, { actorId: user.id, action: "auth.logout" }));
  await destroySession();
  redirect("/login");
}

export async function forgotAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const addr = email.parse(str(fd, "email"));
    const res = await auth.requestPasswordReset(addr, await requestMeta());
    if ("ok" in res && res.ok === false) throw new UserError(res.reason);
    return {
      ok: true,
      at: Date.now(),
      message: "If an account exists for that email, a reset link is on its way.",
      data: { sent: true, devLink: "devLink" in res ? res.devLink : undefined },
    };
  });
}

export async function resetAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const token = str(fd, "token") ?? "";
    const pw = password.parse(str(fd, "password"));
    if (pw !== str(fd, "confirm")) throw new UserError("The passwords don't match.", "confirm");
    const { userId } = await auth.resetPassword(token, pw, await requestMeta());
    await createSession(userId);
    redirect(await landingFor(userId));
  });
}

export async function resendVerificationAction(_: ActionState): Promise<ActionState> {
  return runAction(async () => {
    const user = await getSessionUser();
    if (!user) throw new UserError("Sign in first.");
    const res = await auth.resendVerification(user.id);
    if ("reason" in res && res.ok === false) throw new UserError(res.reason);
    return { ok: true, at: Date.now(), message: res.already ? "Your email is already confirmed." : `We sent a new link to ${user.email}.` };
  });
}

export async function acceptInviteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async () => {
    const user = await getSessionUser();
    if (!user) throw new UserError("Sign in first.");
    const token = str(fd, "token") ?? "";
    const { slug } = await withSystem((tx) => acceptInvitation(tx, token, { id: user.id, email: user.email }));
    redirect(`/app/${slug}`);
  });
}
