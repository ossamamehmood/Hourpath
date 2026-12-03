"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Ban, Check, FileDown, Plus, RotateCcw, Send, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/ui/form";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Button, SubmitButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { createInvoiceAction, invoiceStatusAction, saveInvoiceAction } from "@/app/app/actions";
import { money } from "@/lib/format";

/* ---------------------------------------------------------------------- */
/* New invoice                                                             */
/* ---------------------------------------------------------------------- */

export function NewInvoiceForm({
  slug,
  clients,
  defaults,
}: {
  slug: string;
  clients: { id: string; name: string }[];
  defaults: { clientId?: string; from: string; to: string };
}) {
  return (
    <ActionForm action={createInvoiceAction.bind(null, slug)}>
      <Field label="Client" name="clientId">
        {(p) => (
          <Select {...p} name="clientId" defaultValue={defaults.clientId ?? clients[0]?.id} required>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="From" name="from">
          {(p) => <Input {...p} type="date" name="from" defaultValue={defaults.from} required />}
        </Field>
        <Field label="To" name="to">
          {(p) => <Input {...p} type="date" name="to" defaultValue={defaults.to} required />}
        </Field>
      </div>
      <Checkbox name="onlyApproved" label="Only weeks the client approved" hint="Leaves out time from weeks the client hasn't signed off in their portal." />
      <p className="text-[13px] text-muted">
        Billable time that isn&apos;t on an invoice yet becomes one line per project and rate. Fixed-price projects are billed once, at their price. You can edit every line before you issue it.
      </p>
      <SubmitButton variant="accent" pendingLabel="Building…">
        Create draft
      </SubmitButton>
    </ActionForm>
  );
}

export function NewInvoiceButton({
  slug,
  clients,
  defaults,
  label = "New invoice",
  variant = "accent",
  size = "md",
}: {
  slug: string;
  clients: { id: string; name: string }[];
  defaults: { clientId?: string; from: string; to: string };
  label?: string;
  variant?: "accent" | "secondary" | "primary";
  size?: "sm" | "md";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size={size} icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)} disabled={clients.length === 0}>
        {label}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New invoice" description="Pick the client and the dates to bill." size="sm">
        {open && <NewInvoiceForm slug={slug} clients={clients} defaults={defaults} />}
      </Dialog>
    </>
  );
}

/* ---------------------------------------------------------------------- */
/* Status actions                                                          */
/* ---------------------------------------------------------------------- */

export function InvoiceActions({ slug, id, status, pdfHref }: { slug: string; id: string; status: "draft" | "sent" | "paid" | "void"; pdfHref: string }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<null | "issue" | "void" | "delete">(null);
  // The editor says when the draft has unsaved changes, so it can't be issued half-saved.
  const [unsaved, setUnsaved] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setUnsaved(Boolean((e as CustomEvent<boolean>).detail));
    window.addEventListener("hp-invoice-dirty", on);
    return () => window.removeEventListener("hp-invoice-dirty", on);
  }, []);
  const router = useRouter();
  const { toast } = useToast();
  const run = (op: "issue" | "paid" | "unpaid" | "void" | "delete") =>
    start(async () => {
      const r = await invoiceStatusAction(slug, id, op);
      toast(r.ok ? { tone: "success", title: r.message ?? "Done" } : { tone: "error", title: r.error ?? "That didn't work." });
      setConfirm(null);
      router.refresh();
    });
  const copy = {
    issue: { title: "Issue this invoice?", body: "It gets the next invoice number and can't be edited after this. Your client's viewers see it in their portal.", cta: "Issue invoice", variant: "accent" as const },
    void: { title: "Void this invoice?", body: "It stays on record with its number, marked void. Its time is freed so you can bill it again.", cta: "Void invoice", variant: "danger" as const },
    delete: { title: "Delete this draft?", body: "The draft is removed and its time is freed to bill again.", cta: "Delete draft", variant: "danger" as const },
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a href={pdfHref} target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-line-strong bg-raised px-4 text-sm font-medium shadow-1 transition hover:border-[var(--signal-500)]">
        <FileDown className="h-4 w-4" aria-hidden />
        PDF
      </a>
      {status === "draft" && (
        <>
          <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => setConfirm("delete")} disabled={pending}>
            Delete
          </Button>
          <Button
            variant="accent"
            icon={<Send className="h-4 w-4" />}
            onClick={() => setConfirm("issue")}
            loading={pending && confirm === "issue"}
            disabled={unsaved}
            title={unsaved ? "Save the draft first" : undefined}
          >
            Issue invoice
          </Button>
        </>
      )}
      {status === "sent" && (
        <>
          <Button variant="ghost" icon={<Ban className="h-4 w-4" />} onClick={() => setConfirm("void")} disabled={pending}>
            Void
          </Button>
          <Button variant="accent" icon={<Check className="h-4 w-4" />} onClick={() => run("paid")} loading={pending}>
            Mark paid
          </Button>
        </>
      )}
      {status === "paid" && (
        <Button variant="secondary" icon={<RotateCcw className="h-4 w-4" />} onClick={() => run("unpaid")} loading={pending}>
          Mark unpaid
        </Button>
      )}
      <Dialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        title={confirm ? copy[confirm].title : ""}
        description={confirm ? copy[confirm].body : undefined}
        size="sm"
        footer={
          confirm && (
            <>
              <Button variant="ghost" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button variant={copy[confirm].variant} loading={pending} onClick={() => run(confirm)}>
                {copy[confirm].cta}
              </Button>
            </>
          )
        }
      >
        <span />
      </Dialog>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Draft editor                                                            */
/* ---------------------------------------------------------------------- */

type EditLine = { key: string; kind: "hours" | "fixed" | "custom"; projectId: string | null; description: string; quantity: string; unit: string };

const toMoney = (cents: number) => (cents / 100).toFixed(2);
const parseNum = (s: string) => {
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};

export function InvoiceEditor({
  slug,
  id,
  currency,
  initial,
}: {
  slug: string;
  id: string;
  currency: string;
  initial: {
    issueDate: string;
    dueDate: string;
    discountCents: number;
    taxBp: number;
    notes: string | null;
    lines: { id: string; kind: "hours" | "fixed" | "custom"; project_id: string | null; description: string; quantity: number; unit_cents: number }[];
  };
}) {
  const [lines, setLines] = useState<EditLine[]>(() =>
    initial.lines.map((l) => ({ key: l.id, kind: l.kind, projectId: l.project_id, description: l.description, quantity: String(l.quantity), unit: toMoney(l.unit_cents) })),
  );
  const [issueDate, setIssueDate] = useState(initial.issueDate);
  const [dueDate, setDueDate] = useState(initial.dueDate);
  const [discount, setDiscount] = useState(toMoney(initial.discountCents));
  const [tax, setTax] = useState(String(initial.taxBp / 100));
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [pending, start] = useTransition();
  const [dirty, setDirty] = useState(false);
  const router = useRouter();
  const { toast } = useToast();
  const touch = () => setDirty(true);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("hp-invoice-dirty", { detail: dirty }));
  }, [dirty]);

  const totals = useMemo(() => {
    const sub = lines.reduce((n, l) => n + Math.round(Math.round(parseNum(l.quantity) * 100) / 100 * Math.round(parseNum(l.unit) * 100)), 0);
    const disc = Math.max(0, Math.round(parseNum(discount) * 100));
    const base = Math.max(0, sub - disc);
    const t = Math.round((base * Math.round(parseNum(tax) * 100)) / 10000);
    return { sub, disc, t, total: base + t };
  }, [lines, discount, tax]);

  const update = (key: string, patch: Partial<EditLine>) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    touch();
  };

  const save = () =>
    start(async () => {
      const r = await saveInvoiceAction(slug, id, {
        issueDate,
        dueDate,
        discountCents: Math.max(0, Math.round(parseNum(discount) * 100)),
        taxBp: Math.min(10000, Math.max(0, Math.round(parseNum(tax) * 100))),
        notes: notes.trim() || null,
        lines: lines.map((l) => ({ kind: l.kind, projectId: l.projectId, description: l.description, quantity: parseNum(l.quantity), unitCents: Math.round(parseNum(l.unit) * 100) })),
      });
      toast(r.ok ? { tone: "success", title: r.message ?? "Saved" } : { tone: "error", title: r.error ?? "That didn't work." });
      if (r.ok) {
        setDirty(false);
        router.refresh();
      }
    });

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Issue date" name="issueDate">
          {(p) => <Input {...p} type="date" value={issueDate} onChange={(e) => (setIssueDate(e.target.value), touch())} />}
        </Field>
        <Field label="Due date" name="dueDate">
          {(p) => <Input {...p} type="date" value={dueDate} onChange={(e) => (setDueDate(e.target.value), touch())} />}
        </Field>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-[12.5px] text-muted">
              <th className="px-3 py-2.5 font-medium">Description</th>
              <th className="w-24 px-3 py-2.5 text-right font-medium">Qty</th>
              <th className="w-32 px-3 py-2.5 text-right font-medium">Rate ({currency})</th>
              <th className="w-32 px-3 py-2.5 text-right font-medium">Amount</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {lines.map((l) => {
                const amount = Math.round(Math.round(parseNum(l.quantity) * 100) / 100 * Math.round(parseNum(l.unit) * 100));
                return (
                  <motion.tr
                    key={l.key}
                    layout
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.22 }}
                    className="border-b border-line last:border-0"
                  >
                    <td className="px-2 py-1.5">
                      <input
                        value={l.description}
                        onChange={(e) => update(l.key, { description: e.target.value })}
                        maxLength={500}
                        aria-label="Description"
                        className="h-9 w-full rounded-lg border border-transparent bg-transparent px-2 outline-none transition hover:border-line focus:border-[var(--signal-500)] focus:bg-raised"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        value={l.quantity}
                        onChange={(e) => update(l.key, { quantity: e.target.value })}
                        inputMode="decimal"
                        aria-label="Quantity"
                        className="h-9 w-full rounded-lg border border-transparent bg-transparent px-2 text-right tabular outline-none transition hover:border-line focus:border-[var(--signal-500)] focus:bg-raised"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        value={l.unit}
                        onChange={(e) => update(l.key, { unit: e.target.value })}
                        inputMode="decimal"
                        aria-label="Rate"
                        className="h-9 w-full rounded-lg border border-transparent bg-transparent px-2 text-right tabular outline-none transition hover:border-line focus:border-[var(--signal-500)] focus:bg-raised"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right font-medium tabular">{money(amount, currency)}</td>
                    <td className="px-1 py-1.5">
                      <button
                        type="button"
                        onClick={() => (setLines((ls) => ls.filter((x) => x.key !== l.key)), touch())}
                        className="grid h-8 w-8 place-items-center rounded-md text-subtle hover:bg-danger-soft hover:text-danger"
                        aria-label={`Remove ${l.description || "line"}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </motion.tr>
                );
              })}
            </AnimatePresence>
          </tbody>
        </table>
        <div className="border-t border-line p-2">
          <Button
            size="sm"
            variant="ghost"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => (setLines((ls) => [...ls, { key: crypto.randomUUID(), kind: "custom", projectId: null, description: "", quantity: "1", unit: "0.00" }]), touch())}
          >
            Add a line
          </Button>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_18rem]">
        <Field label="Notes" name="notes" optional hint="Payment details, thank-you note. Shown on the invoice.">
          {(p) => <Textarea {...p} value={notes} onChange={(e) => (setNotes(e.target.value), touch())} rows={4} maxLength={2000} />}
        </Field>
        <div className="grid content-start gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Discount (${currency})`} name="discount">
              {(p) => <Input {...p} value={discount} onChange={(e) => (setDiscount(e.target.value), touch())} inputMode="decimal" className="text-right" />}
            </Field>
            <Field label="Tax %" name="tax">
              {(p) => <Input {...p} value={tax} onChange={(e) => (setTax(e.target.value), touch())} inputMode="decimal" className="text-right" />}
            </Field>
          </div>
          <dl className="grid gap-1.5 rounded-2xl border border-line bg-sunken p-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="tabular">{money(totals.sub, currency)}</dd>
            </div>
            {totals.disc > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted">Discount</dt>
                <dd className="tabular">-{money(totals.disc, currency)}</dd>
              </div>
            )}
            {totals.t > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted">Tax</dt>
                <dd className="tabular">{money(totals.t, currency)}</dd>
              </div>
            )}
            <div className="mt-1 flex items-baseline justify-between border-t border-line pt-2">
              <dt className="font-medium">Total</dt>
              <dd className="font-display text-xl font-semibold tabular">{money(totals.total, currency)}</dd>
            </div>
          </dl>
        </div>
      </div>

      <AnimatePresence>
        {dirty && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="sticky bottom-4 z-10 flex items-center justify-end gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--signal-500)_50%,var(--line))] bg-raised/95 p-3 shadow-2 backdrop-blur"
          >
            <span className="mr-auto flex items-center gap-2 text-[13px] text-muted">
              <span className="hp-dot" aria-hidden />
              Unsaved changes
            </span>
            <Button variant="accent" loading={pending} onClick={save}>
              Save draft
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
