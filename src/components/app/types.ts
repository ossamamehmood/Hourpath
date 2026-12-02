/** Serializable shapes passed from server components to client components. */
export type RunningDTO = {
  id: string;
  workspaceSlug: string;
  startedAt: string;
  pauseStartedAt: string | null;
  pausedSeconds: number;
  description: string;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  taskId: string | null;
  billable: boolean;
};

export type ProjectOption = {
  id: string;
  name: string;
  color: string;
  clientName: string | null;
  billable: boolean;
};

export type TaskOption = { id: string; projectId: string; name: string; status: "open" | "done" };

export type EntryDTO = {
  id: string;
  userId: string;
  userName: string;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  clientName: string | null;
  taskId: string | null;
  taskName: string | null;
  description: string;
  billable: boolean;
  startedAt: string;
  endedAt: string | null;
  seconds: number;
  source: "timer" | "manual";
  locked: boolean;
};
