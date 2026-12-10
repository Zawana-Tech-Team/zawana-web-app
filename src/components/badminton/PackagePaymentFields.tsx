export function PackagePaymentFields({ employeeName, transactionId, online, disabled, onEmployeeName, onTransactionId }: {
  employeeName: string; transactionId: string; online: boolean; disabled: boolean;
  onEmployeeName: (value: string) => void; onTransactionId: (value: string) => void;
}) {
  return <div className="space-y-3">
    <label className="block text-sm font-medium">Employee name <span aria-hidden="true">*</span><input required maxLength={120} autoComplete="name" disabled={disabled} className="mt-1 w-full rounded-xl border p-3" value={employeeName} onChange={event => onEmployeeName(event.target.value)} /></label>
    {online && <label className="block text-sm font-medium">Transaction ID <span aria-hidden="true">*</span><input required minLength={3} maxLength={200} disabled={disabled} className="mt-1 w-full rounded-xl border p-3" value={transactionId} onChange={event => onTransactionId(event.target.value)} placeholder="Reference for the payment received" /><span className="mt-1 block text-xs text-zawana-500">Confirm the payment was received before continuing.</span></label>}
  </div>;
}
