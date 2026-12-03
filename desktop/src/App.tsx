import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { ipc, message, type Policy, type Project, type UpdateInfo, type UpdateProgress, type View } from "./ipc";
import { clock, elapsedSeconds, minutesLabel, slotProgress, timeOfDay } from "./time";

/* Icons (stroke paths, 24 px grid) ----------------------------------------- */
const I = {
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z",
  play: "M7 4.5v15l12-7.5-12-7.5Z",
  stop: "M7 7h10v10H7z",
  pause: "M8 5v14 M16 5v14",
  camera: "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  pulse: "M3 12h4l3-8 4 16 3-8h4",
  apps: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z M12 6v6l4 2",
  browser: "M3 5h18v14H3z M3 9h18",
  close: "M6 6l12 12 M18 6 6 18",
  cloud: "M17.5 19a4.5 4.5 0 1 0-1.4-8.8A6 6 0 1 0 6 18.9",
};
function Icon({ d, label }: { d: string; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden={label ? undefined : true} aria-label={label} role={label ? "img" : undefined}>
      {d.split(" M").map((p, i) => (
        <path key={i} d={i === 0 ? p : `M${p}`} />
      ))}
    </svg>
  );
}
function Mark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden>
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="#0B0C0A" stroke="var(--line-strong)" />
      <g transform="translate(4.5 5) scale(0.69)" fill="none">
        <path d="M9 4.75V27.25" stroke="#F5F5F0" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M9 17.25c0-4.4 3.2-7.25 7.25-7.25s7 2.85 7 7.25v2.5" stroke="#F5F5F0" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="23.25" cy="25.75" r="2.75" fill="#C3EA3B" />
      </g>
    </svg>
  );
}

/* Shared pieces ------------------------------------------------------------ */
function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}

function Alert({ children, tone = "error", onClose }: { children: ReactNode; tone?: "error" | "info"; onClose?: () => void }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`alert ${tone === "info" ? "info" : ""}`}>
      <span>{children}</span>
      {onClose && (
        <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={onClose} aria-label="Dismiss">
          <Icon d={I.close} />
        </button>
      )}
    </div>
  );
}

function Header({ view, onSettings }: { view: View; onSettings?: () => void }) {
  return (
    <header className="top">
      <div className="brand">
        <Mark />
        hourpath
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        {view.phase === "ready" && (
          <span className={`conn ${view.online ? "" : "off"}`} title={view.online ? "Connected" : "Offline: saving here and sending later"}>
            <i />
            {view.online ? "Connected" : "Offline"}
          </span>
        )}
        {onSettings && (
          <button className="icon-btn" onClick={onSettings} aria-label="Settings">
            <Icon d={I.gear} />
          </button>
        )}
      </div>
    </header>
  );
}

/* Signed out ---------------------------------------------------------------- */
function SignIn({ view }: { view: View }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const pw = useAction();
  const browser = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void pw.run(() => ipc.loginPassword(email, password));
  };
  return (
    <div className="body" style={{ gap: 18, paddingTop: 18 }}>
      <div style={{ display: "grid", gap: 8 }}>
        <h1>Track time from your desktop</h1>
        <p className="muted">Sign in to your HourPath account. Your timer stays in sync with the website.</p>
      </div>
      {view.notice && <Alert tone="info" onClose={() => void ipc.dismissNotice()}>{view.notice}</Alert>}
      <div style={{ display: "grid", gap: 8 }}>
        <button className="btn primary lg block" disabled={browser.busy} onClick={() => void browser.run(() => ipc.loginBrowser())}>
          <Icon d={I.browser} />
          {browser.busy ? "Opening your browser…" : "Sign in with your browser"}
        </button>
        {browser.error && <Alert>{browser.error}</Alert>}
        <p className="muted small" style={{ textAlign: "center" }}>Best if you use Google or a password manager.</p>
      </div>
      <div className="or">or use your email</div>
      <form onSubmit={submit} style={{ display: "grid", gap: 12 }} noValidate>
        {pw.error && <Alert>{pw.error}</Alert>}
        <div className="field">
          <label htmlFor="email">Work email</label>
          <input id="email" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <button className="btn secondary block" type="submit" disabled={pw.busy || !email || !password}>
          {pw.busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="muted small" style={{ textAlign: "center" }}>
        New to HourPath?{" "}
        <button className="link" onClick={() => void ipc.openWeb("/signup")}>Create an account</button>
        {" · "}
        <button className="link" onClick={() => void ipc.openWeb("/forgot-password")}>Forgot password</button>
      </p>
    </div>
  );
}

function Waiting({ view }: { view: View }) {
  const now = useNow();
  const w = view.waiting!;
  const left = Math.max(0, Math.round((Date.parse(w.expiresAt) - now) / 1000));
  return (
    <div className="body" style={{ gap: 16, paddingTop: 18 }}>
      <div style={{ display: "grid", gap: 8 }}>
        <h1>Approve in your browser</h1>
        <p className="muted">We opened HourPath in your browser. Check this code matches the one on the page, then click Approve.</p>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <div className="code" aria-label={`Code ${w.userCode.split("").join(" ")}`}>{w.userCode}</div>
      </div>
      <p className="muted small" style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="spinner" style={{ width: 14, height: 14 }} aria-hidden />
        Waiting for approval. The code works for {Math.ceil(left / 60)} more {left > 60 ? "minutes" : "minute"}.
      </p>
      <div className="row">
        <button className="btn secondary" onClick={() => void ipc.openApprovalAgain()}>Open the page again</button>
        <button className="btn secondary" onClick={() => void ipc.cancelLogin()}>Cancel</button>
      </div>
    </div>
  );
}

/* What's recorded ----------------------------------------------------------- */
function Recording({ policy, lastShot }: { policy: Policy | null; lastShot?: string | null }) {
  if (!policy) return null;
  const items = [
    { on: true, icon: I.clock, text: "Time on the timer", note: "always" },
    {
      on: policy.screenshots,
      icon: I.camera,
      text: policy.screenshots ? `Screenshots, one every ${minutesLabel(policy.screenshotIntervalMin)}` : "No screenshots",
      note: policy.screenshots && lastShot ? `last ${timeOfDay(lastShot)}` : undefined,
    },
    { on: policy.activity, icon: I.pulse, text: policy.activity ? "Activity level (counts of keys and clicks)" : "No activity level" },
    {
      on: policy.apps,
      icon: I.apps,
      text: policy.apps ? (policy.windowTitles ? "App names and window titles" : "App names") : "No app names",
    },
  ];
  return (
    <div className="card rec" aria-label="What this app records">
      {items.map((it) => (
        <div key={it.text} className={`rec-item ${it.on ? "" : "off"}`}>
          <Icon d={it.icon} />
          <span>{it.text}</span>
          {it.note && <small>{it.note}</small>}
        </div>
      ))}
    </div>
  );
}

function Privacy({ view }: { view: View }) {
  const ws = view.workspaces.find((w) => w.slug === view.workspace);
  return (
    <div className="body" style={{ gap: 14, paddingTop: 18 }}>
      <div style={{ display: "grid", gap: 8 }}>
        <h1>What HourPath records here</h1>
        <p className="muted">
          Only while your timer is running, and only what {ws ? <strong>{ws.name}</strong> : "your workspace"} has switched on. Your workspace admin can change this, and you&apos;ll see it here.
        </p>
      </div>
      <Recording policy={view.recording} />
      {view.platform === "macos" && view.recording?.screenshots && <MacScreenNote />}
      <p className="muted small">
        Activity is a count of key presses and mouse clicks, never which keys. You can delete any 10-minute block in your Timeline on the website, if your workspace allows it.
      </p>
      <button className="btn primary lg block" onClick={() => void ipc.ackPrivacy()}>Got it</button>
    </div>
  );
}

/** macOS asks once for Screen Recording before screenshots (and window titles) work. */
function MacScreenNote() {
  return (
    <div className="alert info" style={{ display: "grid", gap: 8 }}>
      <span>
        Your workspace takes screenshots. On a Mac, allow <strong>HourPath</strong> under Screen &amp; System Audio Recording, then quit and reopen HourPath.
      </span>
      <button className="btn secondary" style={{ height: 34, justifySelf: "start" }} onClick={() => void ipc.openScreenSettings()}>
        Open Screen Recording settings
      </button>
    </div>
  );
}

/* The timer ------------------------------------------------------------------ */
function ProjectPicker({ projects, value, onChange, id }: { projects: Project[]; value: string; onChange: (v: string) => void; id: string }) {
  const groups = useMemo(() => {
    const m = new Map<string, Project[]>();
    for (const p of projects) {
      const k = p.clientName ?? "No client";
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return [...m.entries()];
  }, [projects]);
  return (
    <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">No project</option>
      {groups.map(([client, list]) => (
        <optgroup key={client} label={client}>
          {list.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function SlotBar({ now, offset, running }: { now: number; offset: number; running: boolean }) {
  const p = slotProgress(now, offset);
  const filled = p * 10;
  const minutesLeft = Math.ceil((1 - p) * 10);
  return (
    <>
      <div className="slot" role="img" aria-label={`This 10-minute block is ${Math.round(p * 100)}% through`}>
        {Array.from({ length: 10 }, (_, i) => (
          <i key={i}>
            <b style={{ transform: `scaleX(${running ? Math.max(0, Math.min(1, filled - i)) : 0})` }} />
          </i>
        ))}
      </div>
      <div className="slot-caption">
        <span>This 10-minute block</span>
        <span>{running ? `${minutesLeft} min left` : "Paused"}</span>
      </div>
    </>
  );
}

function Main({ view, onSettings }: { view: View; onSettings: () => void }) {
  const now = useNow();
  const ws = view.workspace ?? "";
  const running = view.running;
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState("");
  const [taskId, setTaskId] = useState("");
  const [description, setDescription] = useState("");
  const act = useAction();

  useEffect(() => {
    if (!ws) return;
    let live = true;
    ipc.projects(ws).then((p) => live && setProjects(p)).catch(() => {});
    return () => {
      live = false;
    };
  }, [ws, running?.id]);

  const project = projects.find((p) => p.id === projectId);
  const trackable = view.workspaces.filter((w) => w.canTrack);
  const shown = running ? elapsedSeconds(running, now, view.clockOffsetMs) : 0;
  const elsewhere = running && running.workspaceSlug !== ws ? view.workspaces.find((w) => w.slug === running.workspaceSlug) : null;

  const start = () => act.run(() => ipc.start(ws, projectId || null, taskId || null, description.trim()));

  return (
    <>
      <div className="body">
        <UpdateBanner />
        {view.notice && <Alert tone="info" onClose={() => void ipc.dismissNotice()}>{view.notice}</Alert>}
        {trackable.length > 1 && (
          <div className="field">
            <label htmlFor="ws">Workspace</label>
            <select id="ws" className="select" value={ws} onChange={(e) => void ipc.selectWorkspace(e.target.value)}>
              {trackable.map((w) => (
                <option key={w.slug} value={w.slug}>{w.name}</option>
              ))}
            </select>
          </div>
        )}
        {trackable.length === 0 && (
          <Alert tone="info">Your account can&apos;t track time in any workspace yet. Ask an admin to invite you, or create a workspace on the website.</Alert>
        )}

        <section className={`card timer${running ? (running.paused ? " paused" : " live") : ""}`} aria-label="Timer">
          {running ? (
            <>
              <div className="what">
                <span className="dot" style={{ background: running.projectColor ?? undefined }} />
                <span>{running.projectName ?? "No project"}</span>
              </div>
              {running.description && <p className="muted" style={{ marginTop: -8 }}>{running.description}</p>}
              <div className={`clock ${running.paused ? "paused" : ""}`} aria-live="off">{clock(shown)}</div>
              <SlotBar now={now} offset={view.clockOffsetMs} running={!running.paused} />
              {elsewhere && <p className="muted small">Running in {elsewhere.name}.</p>}
              <div className="row">
                <button className="btn secondary" disabled={act.busy} onClick={() => void act.run(() => ipc.pause(!running.paused))}>
                  <Icon d={running.paused ? I.play : I.pause} />
                  {running.paused ? "Resume" : "Pause"}
                </button>
                <button className="btn primary" disabled={act.busy} onClick={() => void act.run(() => ipc.stop())}>
                  <Icon d={I.stop} />
                  Stop
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="desc">What are you working on?</label>
                <input
                  id="desc"
                  className="input"
                  placeholder="Homepage wireframes"
                  value={description}
                  maxLength={2000}
                  onChange={(e) => setDescription(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && ws && !act.busy && void start()}
                />
              </div>
              <div className="field">
                <label htmlFor="project">Project</label>
                <ProjectPicker id="project" projects={projects} value={projectId} onChange={(v) => (setProjectId(v), setTaskId(""))} />
              </div>
              {project && project.tasks.length > 0 && (
                <div className="field">
                  <label htmlFor="task">Task</label>
                  <select id="task" className="select" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
                    <option value="">No task</option>
                    {project.tasks.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="clock" style={{ color: "var(--subtle)" }}>0:00</div>
              <button className="btn primary lg block" disabled={!ws || act.busy} onClick={() => void start()}>
                <Icon d={I.play} />
                {act.busy ? "Starting…" : "Start timer"}
              </button>
            </>
          )}
          {act.error && <Alert>{act.error}</Alert>}
        </section>

        <Recording policy={view.recording} lastShot={running ? view.lastShot : null} />
        {view.platform === "macos" && view.recording?.screenshots && running && !view.lastShot && <MacScreenNote />}

        {(view.pendingShots > 0 || !view.online) && (
          <p className="muted small" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ width: 16, height: 16, flex: "none" }}><Icon d={I.cloud} /></span>
            {view.online
              ? `Uploading ${view.pendingShots} screenshot${view.pendingShots === 1 ? "" : "s"}…`
              : `Offline. ${view.pendingShots ? `${view.pendingShots} screenshot${view.pendingShots === 1 ? "" : "s"} saved here, ` : "Activity is saved here and "}sent when you reconnect.`}
          </p>
        )}
      </div>
      <footer className="foot">
        <button className="link" onClick={() => void ipc.openWeb(ws ? `/app/${ws}/timeline` : "/app")}>Open my Timeline</button>
        <button className="link" onClick={onSettings}>Settings</button>
      </footer>
    </>
  );
}

/* Idle ------------------------------------------------------------------------ */
function IdleSheet({ view }: { view: View }) {
  const act = useAction();
  const idle = view.idle!;
  return (
    <div className="scrim" role="dialog" aria-modal="true" aria-labelledby="idle-title">
      <div className="sheet">
        <div style={{ display: "grid", gap: 6 }}>
          <h2 id="idle-title" style={{ fontSize: 18 }}>You were away for {minutesLabel(Math.max(1, idle.minutes))}</h2>
          <p className="muted">No keyboard or mouse since {timeOfDay(idle.since)}. What should happen to that time?</p>
        </div>
        {act.error && <Alert>{act.error}</Alert>}
        <div style={{ display: "grid", gap: 8 }}>
          <button className="btn primary block" disabled={act.busy} onClick={() => void act.run(() => ipc.resolveIdle("keep"))}>
            Keep it, I was working
          </button>
          <button className="btn secondary block" disabled={act.busy} onClick={() => void act.run(() => ipc.resolveIdle("discard"))}>
            Remove it and keep tracking
          </button>
          <button className="btn secondary block" disabled={act.busy} onClick={() => void act.run(() => ipc.resolveIdle("stop"))}>
            Remove it and stop
          </button>
        </div>
      </div>
    </div>
  );
}

/* Settings -------------------------------------------------------------------- */
function Settings({ view, onClose }: { view: View; onClose: () => void }) {
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const out = useAction();
  useEffect(() => {
    ipc.getAutostart().then(setAutostart).catch(() => setAutostart(false));
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="scrim" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 id="settings-title" style={{ fontSize: 18 }}>Settings</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close settings" autoFocus>
            <Icon d={I.close} />
          </button>
        </div>
        <label className="switch">
          <span>
            {view.platform === "macos" ? "Open at login" : "Start with Windows"}
            <br />
            <span className="muted small">
              {view.platform === "macos" ? "Opens quietly in the menu bar when you log in to your Mac." : "Opens quietly in the tray when you sign in to Windows."}
            </span>
          </span>
          <input
            type="checkbox"
            checked={Boolean(autostart)}
            disabled={autostart === null}
            onChange={(e) => ipc.setAutostart(e.target.checked).then(setAutostart).catch(() => {})}
          />
        </label>
        <div className="field">
          <label htmlFor="idle">Ask about idle time after</label>
          <select id="idle" className="select" value={view.idleMinutes} onChange={(e) => void ipc.setIdleMinutes(Number(e.target.value))}>
            {[5, 10, 15, 20, 30].map((m) => (
              <option key={m} value={m}>{minutesLabel(m)} without keyboard or mouse</option>
            ))}
            <option value={0}>Never ask</option>
          </select>
        </div>
        <div className="divider" />
        <Updates version={view.version} />
        <div className="divider" />
        <div style={{ display: "grid", gap: 10 }}>
          <p className="small muted">
            Signed in as <span style={{ color: "var(--fg)" }}>{view.user?.email}</span>. Closing this window keeps HourPath running {view.platform === "macos" ? "in the menu bar" : "in the tray"}. Quitting it doesn&apos;t stop your timer, so stop it first.
          </p>
          {out.error && <Alert>{out.error}</Alert>}
          <button className="btn danger block" disabled={out.busy} onClick={() => void out.run(() => ipc.logout())}>
            {out.busy ? "Signing out…" : "Sign out of this computer"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Check for updates. When a newer version is out, it downloads, installs and
 * reopens HourPath without any more clicks.
 */
function Updates({ version }: { version: string }) {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const off = ipc.onUpdateProgress(setProgress);
    return () => void off.then((f) => f());
  }, []);
  const run = async () => {
    setBusy(true);
    setError(null);
    setProgress(null);
    try {
      const found = await ipc.checkUpdate();
      setInfo(found);
      if (found.newer && found.automatic) {
        await ipc.installUpdate(); // HourPath restarts when this succeeds
      }
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  const pct = progress?.total ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100)) : null;
  const label = !busy
    ? "Check for updates"
    : progress?.phase === "installing"
      ? "Installing…"
      : progress
        ? `Downloading${pct === null ? "…" : ` ${pct}%`}`
        : "Checking…";
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        <span>Version {version}</span>
        <button className="btn secondary" style={{ height: 32 }} disabled={busy} onClick={() => void run()}>
          {label}
        </button>
      </div>
      {busy && progress && (
        <div
          className="meter"
          role="progressbar"
          aria-label="Update download"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct ?? undefined}
        >
          <span style={{ width: `${progress.phase === "installing" ? 100 : (pct ?? 10)}%` }} />
        </div>
      )}
      {busy && info?.newer && info.automatic && (
        <p className="small muted">
          Updating to {info.latest}. HourPath reopens by itself when it&apos;s done, and your timer keeps running.
        </p>
      )}
      {error && <Alert>{error}</Alert>}
      {!busy && info && !error && (
        <Alert tone="info">
          {info.newer ? (
            <>
              Version {info.latest} is out.{" "}
              <button className="link" onClick={() => void ipc.openReleases()}>Download it</button>
            </>
          ) : (
            "You have the latest version."
          )}
        </Alert>
      )}
    </div>
  );
}

/**
 * Checks for a new version quietly, shortly after launch and every few hours,
 * and offers it in a banner. Installing reopens HourPath; the timer keeps
 * running on the server.
 */
const UPDATE_FIRST_CHECK_MS = 20_000;
const UPDATE_EVERY_MS = 6 * 60 * 60 * 1000;

function UpdateBanner() {
  const [latest, setLatest] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    const look = () =>
      ipc
        .checkUpdate()
        .then((u) => !stop && setLatest(u.newer && u.automatic ? u.latest : null))
        .catch(() => {}); // offline or the update server is down: try again later
    const first = setTimeout(look, UPDATE_FIRST_CHECK_MS);
    const every = setInterval(look, UPDATE_EVERY_MS);
    const off = ipc.onUpdateProgress(setProgress);
    return () => {
      stop = true;
      clearTimeout(first);
      clearInterval(every);
      void off.then((f) => f());
    };
  }, []);
  if (!latest || dismissed === latest) return null;
  const install = async () => {
    setBusy(true);
    setError(null);
    try {
      await ipc.installUpdate(); // HourPath restarts when this succeeds
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  const pct = progress?.total ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100)) : null;
  return (
    <div className="update-banner" role="status">
      {error ? (
        <Alert onClose={() => setError(null)}>{error}</Alert>
      ) : busy ? (
        <>
          <span className="small">
            {progress?.phase === "installing" ? "Installing. HourPath reopens in a moment…" : `Downloading HourPath ${latest}${pct === null ? "…" : ` (${pct}%)`}`}
          </span>
          <div className="meter" aria-hidden>
            <span style={{ width: `${progress?.phase === "installing" ? 100 : (pct ?? 10)}%` }} />
          </div>
        </>
      ) : (
        <div className="update-row">
          <span className="small">HourPath {latest} is ready. Your timer keeps running while it updates.</span>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="btn secondary" style={{ height: 30 }} onClick={() => setDismissed(latest)}>
              Later
            </button>
            <button className="btn primary" style={{ height: 30 }} onClick={() => void install()}>
              Update now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* App ------------------------------------------------------------------------ */
export function App() {
  const [view, setView] = useState<View | null>(null);
  const [settings, setSettings] = useState(false);
  useEffect(() => {
    let off: (() => void) | undefined;
    ipc.onState(setView).then((u) => (off = u));
    ipc.state().then(setView).catch(() => {});
    return () => off?.();
  }, []);
  if (!view) {
    return (
      <div className="center">
        <span className="spinner" aria-label="Loading" />
      </div>
    );
  }
  const ready = view.phase === "ready";
  return (
    <div className="app">
      <Header view={view} onSettings={ready ? () => setSettings(true) : undefined} />
      {view.phase === "signedOut" && <SignIn view={view} />}
      {view.phase === "waiting" && <Waiting view={view} />}
      {view.phase === "loading" && (
        <div className="center">
          <span className="spinner" aria-label="Loading" />
        </div>
      )}
      {ready && !view.seenPrivacy && <Privacy view={view} />}
      {ready && view.seenPrivacy && <Main view={view} onSettings={() => setSettings(true)} />}
      {ready && view.idle && <IdleSheet view={view} />}
      {ready && settings && <Settings view={view} onClose={() => setSettings(false)} />}
    </div>
  );
}
