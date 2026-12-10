import { OPERATING_SLOT_COUNT } from "../../utils/operatingHours";
import { useDialog } from "../Interactions";
import { motion, useReducedMotion } from "framer-motion";
import { motionTokens } from "../../design/motion";
import { Children, useState, type ReactNode } from "react";
import { X, Trash2 } from "lucide-react";
import { Button, Card, Pagination } from "../UI";

export const money = (n: number) => `${n.toLocaleString()} MMK`;

export const localNow = new Date();

export const today = `${localNow.getFullYear()}-${String(localNow.getMonth() + 1).padStart(2, '0')}-${String(localNow.getDate()).padStart(2, '0')}`;

export function Table({
  headers,
  children,
  paginate = true
}: {
  headers: string[];
  children: ReactNode;
  paginate?: boolean
}) {
  const [page, setPage] = useState(1);

  const rows = Children.toArray(children);

  const pageSize = 20,
    totalPages = Math.max(1, Math.ceil(rows.length / pageSize)),
    currentPage = Math.min(page, totalPages);

  const visibleRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return <>
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead>
          <tr className="border-b border-zawana-950/8 bg-zawana-950/[.02]">
            {headers.map(h =>
              <th
                key={h}
                className="px-5 py-4 text-[10px] font-black uppercase tracking-[.16em] text-zawana-500"
              >
                {h}
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-zawana-950/8">{visibleRows}</tbody>
      </table>
    </Card>
    {paginate &&
      <Pagination
        page={currentPage}
        totalPages={totalPages}
        total={rows.length}
        onPage={setPage}
      />}
  </>
}

export const Cell = ({ children }: { children: ReactNode }) =>
  <td className="px-5 py-4 align-middle">{children}</td>;

export function OpsModal({
  title,
  subtitle,
  children,
  onClose,
  wide = false
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean
}) {
  const dialogRef = useDialog(onClose);
  const reduced = useReducedMotion();
  return <motion.div
    initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
    transition={{ duration: reduced ? 0 : motionTokens.dialog }}
    className="premium-dialog-backdrop fixed inset-0 z-[120] flex items-center justify-center bg-zawana-950/55 p-4"
    onMouseDown={e => {
      if (e.target === e.currentTarget) onClose()
    }}
  >
    <motion.div
      ref={dialogRef} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
      initial={reduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }}
      transition={{ duration: reduced ? 0 : motionTokens.dialog, ease: motionTokens.ease }}
      className={`premium-dialog-panel premium-dialog-panel--control flex max-h-[calc(100dvh-2rem)] flex-col w-full ${wide ? 'max-w-5xl' : 'max-w-2xl'} overflow-hidden rounded-[30px] border border-white/60 bg-white shadow-[0_40px_120px_rgba(29,27,71,.28)]`}
    >
      <div className="relative shrink-0 overflow-hidden bg-zawana-950 px-6 py-5 text-white">
        <div className="absolute -right-10 -top-14 h-40 w-40 rounded-full border border-zawana-gold/25" />

        <div className="relative flex items-start justify-between gap-5">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[.2em] text-zawana-gold">Zawana control</p>
            <h3 className="mt-1 text-2xl font-black">{title}</h3>
            {subtitle && <p className="mt-1 text-sm text-white/50">{subtitle}</p>}
          </div>
          <button
            type="button" aria-label="Close dialog"
            onClick={onClose}
            className="grid h-10 w-10 place-items-center rounded-full bg-white/10 hover:bg-white/20"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">{children}</div>
    </motion.div>
  </motion.div>
}

export function ConfirmDelete({
  name,
  onCancel,
  onConfirm
}: {
  name: string;
  onCancel: () => void;
  onConfirm: () => void
}) {
  return <OpsModal title="Delete record?" subtitle="This cannot be undone." onClose={onCancel}>
    <div className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-800">
      <b>{name}</b> will be permanently removed.</div>

    <div className="mt-5 flex justify-end gap-2">
      <Button variant="secondary" onClick={onCancel}>Cancel</Button>
      <Button variant="danger" onClick={onConfirm}>
        <Trash2 size={15} /> Delete</Button>
    </div>
  </OpsModal>
}

export function parseSlot(value: string) {
  const v = value.trim();

  const twentyFour = v.match(/^(\d{2}):(\d{2})$/);

  if (twentyFour) {
    const h = Number(twentyFour[1]);
    const min = Number(twentyFour[2]);

    return h >= 0 && h <= 23 && min >= 0 && min <= 59 ? h * 60 + min : NaN;
  }

  const m = v.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return NaN;

  let h = Number(m[1]);
  const min = Number(m[2]);
  const ap = m[3].toUpperCase();

  if (h < 1 || h > 12 || min > 59) return NaN;

  if (h === 12) h = 0;
  if (ap === 'PM') h += 12;
  return h * 60 + min;
}

export function rangeOf(value: string) {
  const parts = value.split(/\s*(?:—|–|-)\s*/);
  if (parts.length !== 2) return null;
  const a = parseSlot(parts[0]),
    b = parseSlot(parts[1]);
  return Number.isFinite(a) && Number.isFinite(b) && b > a ? { start: a, end: b } : null;
}

export function slotOverlaps(a: string, b: string) {
  const x = rangeOf(a),
    y = rangeOf(b);
  return !!x && !!y && x.start < y.end && y.start < x.end;
}

export const courtSlots = Array.from({ length: OPERATING_SLOT_COUNT }, (_, i) => {
  const h = 6 + i;
  const f = (x: number) => `${x % 12 || 12}:00 ${x >= 12 ? 'PM' : 'AM'}`;
  return `${f(h)} — ${f(h + 1)}`
});

export const escapeReceiptText = (value: string) =>
  value.replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));

export function openReceiptWindow() {
  // Open synchronously from the cashier's click so browsers allow the later
  // print dialog after the sale API has returned.
  return window.open('', '_blank', 'popup,width=420,height=720');
}

export async function printReceipt(
  receipt: {
    business: string;
    customer: string;
    items: { name: string; qty: number; price: number }[];
    subtotal: number;
    discount: number;
    tax: number;
    total: number;
    paymentMethod: string;
    reference?: string;
    location?: string;
    court?: string;
    staff?: string
  },
  target?: Window | null
) {
  const printWindow = target || window.open('', '_blank', 'popup,width=420,height=720');
  if (!printWindow)
    throw new Error(
      'Sale saved, but the receipt window was blocked. Allow pop-ups for this site and print the receipt again.'
    );
  const doc = printWindow.document;

  const rows = receipt.items
    .map(
      i =>
        `<tr><td>${escapeReceiptText(i.name)}</td><td style="text-align:center">${i.qty}</td><td style="text-align:right">${(i.price * i.qty).toLocaleString()}</td></tr>`
    )
    .join('');

  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeReceiptText(receipt.business)} Receipt</title><style>@page{size:80mm auto;margin:3mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;width:74mm;margin:0 auto;color:#111;font-size:12px;line-height:1.35}h1{font-size:19px;text-align:center;margin:0 0 2px;letter-spacing:2px}.muted{color:#555;font-size:10px}.center{text-align:center}.rule{border-top:1px dashed #777;margin:7px 0}table{width:100%;border-collapse:collapse}td{padding:3px 0;vertical-align:top}td:first-child{overflow-wrap:anywhere}.total{font-size:15px;font-weight:800}.no-print{margin-top:16px;width:100%;padding:10px;border:0;border-radius:6px;background:#17152f;color:white;font-weight:bold}@media print{.no-print{display:none}body{width:74mm}}</style></head><body><h1>ZAWANA</h1><div class="center"><b>${escapeReceiptText(receipt.business)}</b></div><p class="muted center">${new Date().toLocaleString()}</p><p>Customer: ${escapeReceiptText(receipt.customer)}</p>${receipt.location ? `<p>Location: ${escapeReceiptText(receipt.location)}</p>` : ''}${receipt.court ? `<p>Court: ${escapeReceiptText(receipt.court)}</p>` : ''}<div class="rule"/><table>${rows}</table><div class="rule"/><table><tr><td>Subtotal</td><td style="text-align:right">${receipt.subtotal.toLocaleString()}</td></tr><tr><td>Discount</td><td style="text-align:right">-${receipt.discount.toLocaleString()}</td></tr><tr><td>Tax</td><td style="text-align:right">${receipt.tax.toLocaleString()}</td></tr><tr class="total"><td>Total</td><td style="text-align:right">${receipt.total.toLocaleString()} MMK</td></tr></table><div class="rule"/><p>Payment: <b>${escapeReceiptText(receipt.paymentMethod)}</b></p>${receipt.reference ? `<p>Receipt: ${escapeReceiptText(receipt.reference)}</p>` : ''}${receipt.staff ? `<p>Served by: ${escapeReceiptText(receipt.staff)}</p>` : ''}<p class="center muted">Thank you for choosing Zawana.</p><button class="no-print" onclick="window.print()">Print receipt</button><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),250));window.onafterprint=()=>setTimeout(()=>window.close(),500)</script></body></html>`
  );
  doc.close();
}
