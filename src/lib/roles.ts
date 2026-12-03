/**
 * Role-based permissions. This file is shared by server and client, but only
 * the server's checks are authoritative. The UI uses it to hide controls.
 */
export const ROLES = ["owner", "admin", "manager", "lead", "member", "freelancer", "client_viewer"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  manager: "Project manager",
  lead: "Team lead",
  member: "Employee",
  freelancer: "Freelancer",
  client_viewer: "Client viewer",
};

export const ROLE_HINT: Record<Role, string> = {
  owner: "Full control, including billing and deleting the workspace.",
  admin: "Manages people, settings and everything in the workspace.",
  manager: "Runs clients and projects, sees all time, approves timesheets.",
  lead: "Sees the team's time, manages tasks and approves timesheets.",
  member: "Tracks their own time on workspace projects.",
  freelancer: "Tracks time only on projects they're assigned to. Rates hidden.",
  client_viewer: "Sees one client's hours, slots and bills. Can approve weeks and comment, but not track or edit time.",
};

export type Permission =
  | "workspace.manage"
  | "workspace.delete"
  | "members.manage"
  | "clients.manage"
  | "projects.manage"
  | "tasks.manage"
  | "time.track"
  | "time.view_all"
  | "time.edit_all"
  | "timesheets.approve"
  | "reports.view_all"
  | "rates.view"
  | "invoices.manage"
  | "share.manage"
  | "screenshots.view_all"
  | "audit.view";

const MATRIX: Record<Permission, Role[]> = {
  "workspace.manage": ["owner", "admin"],
  "workspace.delete": ["owner"],
  "members.manage": ["owner", "admin"],
  "clients.manage": ["owner", "admin", "manager"],
  "projects.manage": ["owner", "admin", "manager"],
  "tasks.manage": ["owner", "admin", "manager", "lead"],
  "time.track": ["owner", "admin", "manager", "lead", "member", "freelancer"],
  "time.view_all": ["owner", "admin", "manager", "lead"],
  "time.edit_all": ["owner", "admin", "manager"],
  "timesheets.approve": ["owner", "admin", "manager", "lead"],
  "reports.view_all": ["owner", "admin", "manager", "lead"],
  "rates.view": ["owner", "admin", "manager"],
  "invoices.manage": ["owner", "admin", "manager"],
  "share.manage": ["owner", "admin", "manager"],
  "screenshots.view_all": ["owner", "admin"],
  "audit.view": ["owner", "admin"],
};

export function can(role: Role, permission: Permission) {
  return MATRIX[permission].includes(role);
}

export function permissionsFor(role: Role): Permission[] {
  return (Object.keys(MATRIX) as Permission[]).filter((p) => can(role, p));
}

/** Roles a given role may assign to others. Owners are never assigned through invites. */
export function assignableRoles(role: Role): Role[] {
  if (role === "owner" || role === "admin") return ["admin", "manager", "lead", "member", "freelancer", "client_viewer"];
  return [];
}

export const PERMISSION_MATRIX = MATRIX;
