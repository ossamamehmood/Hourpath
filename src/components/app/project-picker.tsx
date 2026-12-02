"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, FolderClosed, Search } from "lucide-react";
import { Floating } from "@/components/ui/floating";
import { ProjectDot } from "@/components/ui/misc";
import { cn } from "@/lib/cn";
import type { ProjectOption } from "./types";

export function ProjectPicker({
  projects,
  value,
  onChange,
  className,
  disabled,
  compact,
}: {
  projects: ProjectOption[];
  value: string | null;
  onChange: (p: ProjectOption | null) => void;
  className?: string;
  disabled?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = projects.find((p) => p.id === value) ?? null;

  const options = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle
      ? projects.filter((p) => p.name.toLowerCase().includes(needle) || (p.clientName ?? "").toLowerCase().includes(needle))
      : projects;
    return [null, ...list] as (ProjectOption | null)[];
  }, [projects, q]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !panel.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);


  const choose = (p: ProjectOption | null) => {
    onChange(p);
    setOpen(false);
    setQ("");
  };

  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        ref={button}
        type="button"
        disabled={disabled}
        onClick={() => {
          setOpen((o) => !o);
          setActive(0);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "flex h-10 w-full items-center gap-2 rounded-[10px] px-3 text-left text-sm transition-colors",
          compact ? "hover:bg-sunken" : "border border-line-strong bg-raised hover:border-[color-mix(in_oklab,var(--fg)_30%,transparent)]",
          disabled && "opacity-60",
        )}
      >
        {selected ? <ProjectDot color={selected.color} /> : <FolderClosed className="h-4 w-4 text-subtle" />}
        <span className={cn("min-w-0 flex-1 truncate", !selected && "text-subtle")}>
          {selected ? (
            <>
              {selected.name}
              {selected.clientName && <span className="text-subtle"> · {selected.clientName}</span>}
            </>
          ) : (
            "No project"
          )}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-subtle" />
      </button>
      {open && (
        <Floating anchor={button} panelRef={panel} className="flex w-[min(340px,calc(100vw-16px))] flex-col overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Search className="h-4 w-4 text-subtle" />
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(options.length - 1, a + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(0, a - 1));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  choose(options[active] ?? null);
                } else if (e.key === "Escape") setOpen(false);
              }}
              placeholder="Find a project or client"
              className="h-10 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle"
              role="combobox"
              aria-controls={listId}
              aria-expanded
              aria-activedescendant={`${listId}-${active}`}
            />
          </div>
          <ul id={listId} role="listbox" className="max-h-72 min-h-0 flex-1 overflow-y-auto p-1">
            {options.map((p, i) => (
              <li
                key={p?.id ?? "none"}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={(p?.id ?? null) === value}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(p)}
                className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm", i === active && "bg-sunken")}
              >
                {p ? <ProjectDot color={p.color} /> : <span className="h-2.5 w-2.5 rounded-full border border-dashed border-line-strong" />}
                <span className="min-w-0 flex-1 truncate">
                  {p ? p.name : <span className="text-muted">No project</span>}
                  {p?.clientName && <span className="text-subtle"> · {p.clientName}</span>}
                </span>
                {(p?.id ?? null) === value && <Check className="h-4 w-4 text-accent-text" />}
              </li>
            ))}
            {options.length === 1 && q && <li className="px-3 py-3 text-sm text-subtle">No projects match &ldquo;{q}&rdquo;.</li>}
          </ul>
        </Floating>
      )}
    </div>
  );
}
