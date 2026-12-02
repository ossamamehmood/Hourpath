/** Errors whose message is safe to show to the user. */
export class UserError extends Error {
  readonly field?: string;
  constructor(message: string, field?: string) {
    super(message);
    this.field = field;
  }
}

export class NotFoundError extends UserError {
  constructor(what = "That item") {
    super(`${what} doesn't exist or you don't have access to it.`);
  }
}

export class ForbiddenError extends UserError {
  constructor(message = "You don't have permission to do that.") {
    super(message);
  }
}

/** Translate Postgres constraint violations into friendly messages. */
export function fromDbError(err: unknown): UserError | null {
  const e = err as { code?: string; constraint?: string; constraint_name?: string; message?: string };
  const constraint = e.constraint ?? e.constraint_name ?? "";
  const msg = e.message ?? "";
  if (e.code === "23P01" || constraint === "time_entries_no_overlap" || msg.includes("time_entries_no_overlap")) {
    return new UserError("This time overlaps another entry. Adjust the start or end so they don't overlap.", "startedAt");
  }
  if (constraint === "time_entries_one_running" || msg.includes("time_entries_one_running")) {
    return new UserError("You already have a timer running. Stop it first, or switch to this one.");
  }
  if (e.code === "23505" && (constraint.includes("slug") || msg.includes("workspaces_slug_key"))) {
    return new UserError("That workspace URL is taken. Try another.", "slug");
  }
  if (e.code === "23505" && (constraint === "users_email_key" || msg.includes("users_email_key"))) {
    return new UserError("An account with this email already exists.", "email");
  }
  if (e.code === "23505" && msg.includes("invitations_open_key")) {
    return new UserError("There's already an open invitation for this email.", "email");
  }
  if (e.code === "23514") {
    return new UserError("Some values are out of range. Check the form and try again.");
  }
  return null;
}
