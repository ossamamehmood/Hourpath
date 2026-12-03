"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Check, CircleSlash, MessageSquare, Trash2, Undo2 } from "lucide-react";
import { addSlotCommentAction, deleteSlotCommentAction, resolveSlotRequestAction } from "@/app/app/actions";
import { Avatar } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { relative } from "@/lib/format";
import { cn } from "@/lib/cn";

export type ThreadComment = {
  id: string;
  authorId: string | null;
  authorName: string;
  authorRole: string | null;
  kind: "comment" | "removal_request";
  body: string;
  createdAt: string;
  resolvedAt: string | null;
  resolvedByName: string | null;
  resolution: "removed" | "kept" | null;
};

export type ThreadPerms = {
  me: string;
  /** Can ask for a slot to be removed (clients and managers, on someone else's time). */
  canRequest: boolean;
  /** Can remove or keep the slot (its owner, or a manager). */
  canResolve: boolean;
  /** Can delete anyone's open comment (managers). */
  canModerate: boolean;
};

/** Comments on one 10-minute slot, plus removal requests and their outcome. */
export function SlotThread({
  slug,
  userId,
  slotStart,
  comments,
  perms,
  over,
  reveal = false,
}: {
  slug: string;
  userId: string;
  slotStart: string;
  comments: ThreadComment[];
  perms: ThreadPerms;
  over: boolean;
  /** Scroll the thread into view on open (when arriving from a notification). */
  reveal?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!reveal) return;
    const t = setTimeout(() => ref.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 350);
    return () => clearTimeout(t);
  }, [reveal, slotStart]);
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<"comment" | "removal_request">("comment");
  const [reply, setReply] = useState("");
  const [resolving, setResolving] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { toast } = useToast();
  const openRequest = comments.find((c) => c.kind === "removal_request" && !c.resolvedAt);

  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      toast(r.ok ? { tone: "success", title: r.message ?? "Done" } : { tone: "error", title: r.error ?? "That didn't work." });
      if (r.ok) after?.();
      router.refresh();
    });

  return (
    <section ref={ref} aria-label="Comments" className="grid scroll-mt-4 gap-3 border-t border-line pt-4">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <MessageSquare className="h-4 w-4 text-secondary-text" aria-hidden />
        {comments.length ? `${comments.length} comment${comments.length === 1 ? "" : "s"}` : "Comments"}
      </h3>

      <ol className="grid gap-2.5" aria-live="polite">
        <AnimatePresence initial={false}>
          {comments.map((c) => {
            const request = c.kind === "removal_request";
            const mine = c.authorId === perms.me;
            return (
              <motion.li
                key={c.id}
                layout
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className={cn(
                  "rounded-xl border px-3.5 py-3",
                  request && !c.resolvedAt
                    ? "border-[color-mix(in_oklab,var(--amber-500)_55%,transparent)] bg-[color-mix(in_oklab,var(--amber-500)_12%,var(--bg-raised))]"
                    : request
                      ? "border-line bg-sunken"
                      : mine
                        ? "border-[color-mix(in_oklab,var(--signal-500)_45%,transparent)] bg-[color-mix(in_oklab,var(--signal-500)_10%,var(--bg-raised))]"
                        : "border-line bg-raised",
                )}
              >
                <div className="flex items-start gap-2.5">
                  <Avatar name={c.authorName} size={26} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                      <span className="font-medium">{mine ? "You" : c.authorName}</span>
                      {c.authorRole && <span className="text-xs text-subtle">{ROLE_LABEL[c.authorRole as Role] ?? c.authorRole}</span>}
                      <span className="text-xs text-subtle">{relative(c.createdAt)}</span>
                    </p>
                    {request && (
                      <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-[var(--amber-500)] px-2 py-0.5 text-[11px] font-medium text-ink-950">
                        <CircleSlash className="h-3 w-3" aria-hidden />
                        Asked to remove this time
                      </p>
                    )}
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{c.body}</p>
                    {request && c.resolvedAt && (
                      <p className="mt-2 text-xs text-muted">
                        {c.resolution === "removed" ? "Removed" : "Kept"} by {c.resolvedByName ?? "the team"}, {relative(c.resolvedAt)}
                      </p>
                    )}
                    {request && !c.resolvedAt && perms.canResolve && (
                      resolving === c.id ? (
                        <div className="mt-3 grid gap-2">
                          <Textarea value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Add a reply (optional)" rows={2} maxLength={2000} aria-label="Reply" className="min-h-0" />
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="danger" loading={pending} disabled={!over} onClick={() => run(() => resolveSlotRequestAction(slug, c.id, "removed", reply), () => (setResolving(null), setReply("")))}>
                              Remove this time
                            </Button>
                            <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => resolveSlotRequestAction(slug, c.id, "kept", reply), () => (setResolving(null), setReply("")))}>
                              Keep it
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setResolving(null)}>
                              Cancel
                            </Button>
                          </div>
                          {!over && <p className="text-xs text-muted">This slot is still running. You can remove it once it ends.</p>}
                        </div>
                      ) : (
                        <Button size="sm" variant="secondary" className="mt-2.5" icon={<Check className="h-3.5 w-3.5" />} onClick={() => setResolving(c.id)}>
                          Resolve
                        </Button>
                      )
                    )}
                  </div>
                  {!c.resolvedAt && (mine || perms.canModerate) && (
                    <button
                      type="button"
                      onClick={() => run(() => deleteSlotCommentAction(slug, c.id))}
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-subtle hover:bg-danger-soft hover:text-danger"
                      aria-label={mine ? "Delete your comment" : `Delete ${c.authorName}'s comment`}
                    >
                      {request ? <Undo2 className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  )}
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>

      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!body.trim()) return;
          run(() => addSlotCommentAction(slug, userId, slotStart, kind, body), () => (setBody(""), setKind("comment")));
        }}
      >
        {perms.canRequest && (
          <div role="radiogroup" aria-label="Type" className="inline-flex w-fit rounded-full border border-line bg-sunken p-0.5 text-[12.5px]">
            {(
              [
                ["comment", "Comment"],
                ["removal_request", "Ask to remove this time"],
              ] as const
            ).map(([k, label]) => {
              const disabled = k === "removal_request" && Boolean(openRequest);
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  disabled={disabled}
                  title={disabled ? "There's already an open request for this slot." : undefined}
                  onClick={() => setKind(k)}
                  className={cn(
                    "rounded-full px-3 py-1 font-medium transition-colors disabled:opacity-40",
                    kind === k ? (k === "removal_request" ? "bg-[var(--amber-500)] text-ink-950" : "bg-[var(--signal-400)] text-ink-950") : "text-muted hover:text-fg",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={2}
          maxLength={2000}
          className="min-h-[72px]"
          aria-label={kind === "removal_request" ? "Why should this time be removed?" : "Comment"}
          placeholder={kind === "removal_request" ? "Why should this time come off? For example: no activity for most of this block." : "Ask a question or leave feedback on this slot"}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
          }}
        />
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-subtle">The person who tracked it is notified.</p>
          <Button type="submit" size="sm" variant={kind === "removal_request" ? "secondary" : "accent"} loading={pending} disabled={!body.trim()}>
            {kind === "removal_request" ? "Send request" : "Post comment"}
          </Button>
        </div>
      </form>
    </section>
  );
}
