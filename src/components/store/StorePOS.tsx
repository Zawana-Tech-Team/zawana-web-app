import { money, today, openReceiptWindow, printReceipt } from "../operations/OperationsPrimitives";
import { useState } from "react";
import { X, ScanLine, ShoppingCart } from "lucide-react";
import { Button, Card, Empty } from "../UI";
import { useOperations } from "../../context/OperationsContext";
import { mediaImageSrc } from "../ImageUpload";

export function POS({
  mode,
  cart,
  setCart,
  discount: _discount,
  setDiscount,
  notify
}: {
  mode: 'store' | 'badminton';
  cart: any[];
  setCart: (x: any[]) => void;
  discount: number;
  setDiscount: (x: number) => void;
  notify: (s: string) => void
}) {
  const o = useOperations();
  const [productQuery, setProductQuery] = useState(''),
    [discountRate, setDiscountRate] = useState(0),
    [customer, setCustomer] = useState('Walk-in Customer'),
    [dueDate, setDueDate] = useState(
      new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
    );
  const allProducts =
    mode === 'store'
      ? o.products.filter(p => p.status === 'active')
      : o.badmintonPackages
          .filter(p => p.status === 'active')
          .map(p => ({ id: p.id, name: p.title, price: p.price, tax: 0 }));
  const products = allProducts.filter(
    p =>
      !productQuery ||
      `${p.name} ${'sku' in p ? p.sku : ''} ${'barcode' in p ? p.barcode : ''}`
        .toLowerCase()
        .includes(productQuery.toLowerCase())
  );
  const subtotal = cart.reduce((sum, x) => sum + x.price * x.qty, 0),
    taxBase =
      mode === 'store'
        ? cart.reduce((sum, x) => sum +x.price * x.qty * (x.tax || 0) / 100, 0)
        : 0,
    discountAmount = Math.min(subtotal, Math.round(subtotal * discountRate / 100)),
    tax = subtotal ? Math.round(taxBase * (subtotal - discountAmount) / subtotal) : 0,
    final = subtotal - discountAmount + tax;
  const [busy, setBusy] = useState(false);
  const add = (p: any) => {
    const found = cart.find(x => x.id === p.id);
    setCart(
      found
        ? cart.map(x =>x.id === p.id ? { ...x, qty: x.qty + 1 } : x)
        : [...cart, { id: p.id, name: p.name, price: p.price, tax: p.tax || 0, qty: 1 }]
    )
  };
  const complete = async (paymentMethod: 'Cash' | 'Pay Later' | 'Pay Online') => {
    if (!cart.length) {
      notify('Cart is empty.');
      return }
    if (paymentMethod === 'Pay Later' && !customer.trim()) {
      notify('Customer name is required for pay later.');
      return }
    const printTarget = paymentMethod === 'Cash' && mode === 'store' ? openReceiptWindow() : null;
    let receiptWarning = '';
    setBusy(true);
    const business = mode === 'store' ? 'Store' : 'Badminton';
    const items = cart.map(x => ({ name: x.name, qty: x.qty, price: x.price }));
    try {
      let savedOrder: any = null;
      if (mode === 'store') {
        savedOrder = await o.addStoreOrder({
          customer: customer.trim() || 'Walk-in Customer',
          total: final,
          discount: discountAmount,
          tax,
          paid: paymentMethod === 'Pay Later' ? 0 : final,
          itemSummary: items.map(x => `${x.name} ×${x.qty}`).join(', '),
          dueDate: paymentMethod === 'Pay Later' ? dueDate : undefined,
          status: paymentMethod === 'Pay Later' ? 'pending' : 'paid',
          paymentMethod, confirmed: paymentMethod !== 'Pay Later',
          items: cart.map(x => ({ productId: x.id, quantity: x.qty }))
        });
      } else {
        await o.addTransaction({
          date: today,
          customer: customer || 'Walk-in Customer',
          business,
          item: items.map(x => x.name).join(', '),
          amount: subtotal,
          discount: discountAmount,
          tax,
          finalAmount: final,
          paymentMethod,
          staff: 'Badminton FO',
          status: paymentMethod === 'Pay Later' ? 'pending' : 'paid'
        });
      }
      if (paymentMethod === 'Cash' && mode === 'store') {
        try {
          const savedItems = Array.isArray(savedOrder?.items)
            ? savedOrder.items.map((line: any) => ({
                name: String(line.name || 'Item'),
                qty: Number(line.quantity || 1),
                price: Number(line.price || 0)
              }))
            : items;
          const savedDiscount = Number(savedOrder?.discount ?? discountAmount),
            savedTax = Number(savedOrder?.tax ?? tax),
            savedTotal = Number(savedOrder?.total ?? final);
          await printReceipt(
            {
              business,
              customer: customer || 'Walk-in Customer',
              items: savedItems,
              subtotal: savedTotal + savedDiscount - savedTax,
              discount: savedDiscount,
              tax: savedTax,
              total: savedTotal,
              paymentMethod,
              reference: savedOrder?.id
                ? `STORE-${String(savedOrder.id).slice(-8).toUpperCase()}`
                : `ZW-${Date.now().toString().slice(-6)}`
            },
            printTarget
          )
        } catch (printError: any) {
          receiptWarning = printError.message || 'Sale saved; receipt printing failed.'
        }
      }
      setCart([]);
      setDiscount(0);
      setDiscountRate(0);
      notify(
        receiptWarning ||
          (paymentMethod === 'Pay Later'
            ? 'Pay-later order saved.'
            : `Cash sale recorded · ${money(final)}.`)
      )
    } catch (e: any) {
      printTarget?.close();
      notify(e.message || 'Could not complete this sale.')
    } finally {
      setBusy(false)
    }
  };
  return <div className="grid gap-6 lg:grid-cols-[1.3fr_.7fr]">
    <Card className="p-5 md:p-6">
      <div className="mb-4 grid gap-3 md:grid-cols-[1fr_220px]">
        <div className="flex items-center gap-3 rounded-xl border px-3">
          <ScanLine />
          <input
            autoFocus
            className="w-full border-0 p-3 outline-none"
            placeholder="Scan barcode or search product"
            value={productQuery}
            onChange={e => setProductQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                const p = products.find(
                  x =>
                    x.name.toLowerCase() === productQuery.toLowerCase() ||
                    ('barcode' in x && x.barcode === productQuery)
                );
                if (p) {
                  add(p);
                  setProductQuery('')
                }
              }
            }}
          />
        </div>
        {mode === 'store' &&
          <input
            className="rounded-xl border p-3"
            placeholder="Customer name"
            value={customer}
            onChange={e => setCustomer(e.target.value)}
          />}
      </div>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="font-black">
            {mode === 'store' ? 'Store products' : 'Badminton packages'}
          </h2>
          <p className="text-xs text-zawana-500">{products.length} items available</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {products.map(p =>
          <button
            key={p.id}
            onClick={() => add(p)}
            className="overflow-hidden rounded-2xl border bg-white text-left transition hover:border-zawana-gold"
          >
            {'imageUrl' in p && typeof p.imageUrl === 'string' && p.imageUrl ?
              <img
                src={mediaImageSrc(p.imageUrl)}
                alt={p.name}
                className="h-32 w-full object-cover"
              /> :
              <div className="grid h-32 place-items-center bg-zawana-50 text-xs text-zawana-400">
                {mode === 'store' && 'stock' in p ? `Stock ${p.stock}` : 'Zawana'}
              </div>}
            <div className="p-4">
              <b>{p.name}</b>
              <p className="mt-1 text-sm text-zawana-500">
                {money(p.price)}
                {mode === 'store' && 'tax' in p &&
                  <span className="ml-2">· {p.tax}% tax excl.</span>}
              </p>
            </div>
          </button>)}
      </div>
      {!products.length &&
        <Empty title="No matching products" body="Search another product name or barcode." />}
    </Card>
    <Card className="h-fit p-5 md:sticky md:top-5 md:p-6">
      <div className="flex items-center gap-2">
        <ShoppingCart size={18} />
        <h2 className="text-xl font-black">Cart <span className="text-sm text-zawana-500">({cart.reduce((sum, x) => sum + x.qty, 0)})</span>
        </h2>
      </div>
      <div className="my-5 max-h-72 space-y-3 overflow-y-auto">
        {cart.map(x =>
          <div
            key={x.id}
            className="flex items-center justify-between gap-3 rounded-xl bg-zawana-950/4 p-3"
          >
            <div>
              <b>{x.name}</b>
              <p className="text-xs text-zawana-500">
                {x.qty} × {money(x.price)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <b>{money(x.qty * x.price)}</b>
              <button
                aria-label={`Remove ${x.name}`}
                onClick={() => setCart(cart.filter(i => i.id !== x.id))}
              >
                <X size={16} />
              </button>
            </div>
          </div>
        )}
        {!cart.length &&
          <p className="rounded-xl border border-dashed p-5 text-center text-sm text-zawana-400">Scan or select an item to begin.</p>}
      </div>
      <div>
        <p className="mb-2 text-xs font-black uppercase tracking-wider text-zawana-500">Discount preset</p>
        <div className="grid grid-cols-5 gap-2">
          {[0, 5, 10, 15, 20].map(rate =>
            <button
              key={rate}
              onClick={() => {
                setDiscountRate(rate);
                setDiscount(Math.round(subtotal * rate / 100))
              }}
              className={`rounded-lg border px-2 py-2 text-xs font-black ${discountRate === rate ? 'border-zawana-950 bg-zawana-950 text-white' : ''}`}
            >
              {rate}%</button>)}
        </div>
      </div>
      {mode === 'store' && discountRate > 0 &&
        <p className="mt-2 text-xs text-zawana-500">Preset discount: {money(discountAmount)}</p>}
      {mode === 'store' &&
        <input
          className="mt-3 w-full rounded-xl border p-3"
          type="date"
          aria-label="Pay later due date"
          value={dueDate}
          onChange={e => setDueDate(e.target.value)}
        />}
      <div className="mt-4 space-y-2 border-t pt-4 text-sm">
        <div className="flex justify-between">
          <span>Subtotal · tax exclusive</span>
          <b>{money(subtotal)}</b>
        </div>
        <div className="flex justify-between">
          <span>Discount · {discountRate}%</span>
          <b>-{money(discountAmount)}</b>
        </div>
        {mode === 'store' &&
          <div className="flex justify-between">
            <span>Tax</span>
            <b>{money(tax)}</b>
          </div>}
        <div className="flex justify-between border-t pt-3 text-xl">
          <span>Total</span>
          <b>{money(final)}</b>
        </div>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <Button disabled={busy || !cart.length} onClick={() => void complete('Cash')}>Pay cash</Button>
        <Button
          disabled={busy || !cart.length}
          variant="secondary"
          onClick={() => void complete('Pay Later')}
        >Pay later</Button>
        <Button
          disabled={busy || !cart.length}
          variant="secondary"
          onClick={() => void complete('Pay Online')}
        >Pay online</Button>
      </div>
      <p className="mt-3 text-center text-[11px] text-zawana-500">Explicit manual/simulated confirmation. No external charge is made.</p>
    </Card>
  </div>
}
