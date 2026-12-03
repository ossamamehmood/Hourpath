import type { InvoiceRow } from "@/server/services/invoices";
import { Badge } from "@/components/ui/misc";

/** Status in words; an issued invoice past its due date reads as overdue. */
export function statusBadge(i: Pick<InvoiceRow, "status" | "due_date">, today: string) {
  if (i.status === "sent" && i.due_date < today) return <Badge tone="danger">Overdue</Badge>;
  return {
    draft: <Badge tone="neutral">Draft</Badge>,
    sent: <Badge tone="secondary">Awaiting payment</Badge>,
    paid: <Badge tone="accent">Paid</Badge>,
    void: <Badge tone="outline">Void</Badge>,
  }[i.status];
}
