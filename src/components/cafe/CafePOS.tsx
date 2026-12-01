import { money, openReceiptWindow, printReceipt } from "../operations/OperationsPrimitives";
import { SegmentedControl } from "../Interactions";
import { Select } from "../Select";
import { useState } from "react";
import { Plus, Search, Minus, ShoppingCart } from "lucide-react";
import { Badge, Button, Card } from "../UI";
import { useOperations } from "../../context/OperationsContext";
import { useAuth } from "../../context/AuthContext";
import { mediaImageSrc } from "../ImageUpload";
import { CAFE_LOCATIONS, CAFE_PAYMENT_METHODS } from "../../constants/cafe";

export function CafePOS({ notify }: { notify: (s: string) => void }) {
  const { user } = useAuth();
  const [items, setItems] = useState<
    { id: string; name: string; price: number; qty: number; imageUrl?: string | null }[]
  >([]);
  const [location, setLocation] = useState<(typeof CAFE_LOCATIONS)[number]>('Cafe');
  const [courtId, setCourtId] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [paymentMethod, setPaymentMethod] = useState<(typeof CAFE_PAYMENT_METHODS)[number]>('CASH');
  const [customer, setCustomer] = useState('');
  const [discount, setDiscount] = useState(0);
  const [busy, setBusy] = useState(false);
  const o = useOperations();

  const menu = o.menu.filter(
    item =>
      item.available &&
      (!search ||
        `${item.name} ${item.description}`.toLowerCase().includes(search.toLowerCase())) &&
      (category === 'All' || item.category === category)
  );
  const categories = ['All', ...new Set(o.menu.map(item => item.category))];
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const total = Math.max(0, subtotal - discount);
  const usesCourt = location.includes('Badminton Court');

  const add = (item: any) =>
    setItems(current => {
      const row = current.find(entry => entry.id === item.id);
      return row
        ? current.map(entry =>entry.id === item.id ? { ...entry, qty: entry.qty + 1 } : entry)
        : [
            ...current,
            { id: item.id, name: item.name, price: item.price, qty: 1, imageUrl: item.imageUrl }
          ]
    });

  const changeQty = (id: string, delta: number) =>
    setItems(current =>
      current.flatMap(item =>
        item.id !== id ? [item] : item.qty + delta < 1 ? [] : [{ ...item, qty: item.qty + delta }]
      )
    );

  const checkout = async () => {
    if (!items.length) return;
    const printTarget = paymentMethod === 'CASH' ? openReceiptWindow() : null;
    let receiptWarning = '';
    setBusy(true);
    try {
      const result: any = await o.addCafeOrder({
        location,
        ...(usesCourt && courtId ? { courtId } : {}),
        ...(customer.trim() ? { customer: customer.trim() } : {}),
        items: items.map(item => ({ id: item.id, quantity: item.qty })),
        discount,
        paymentMethod, confirmed: true
      });
      const order = result?.order;
      if (paymentMethod === 'CASH') {
        try {
          await printReceipt(
            {
              business: 'ZAWANA CAFE',
              customer: customer || 'Walk-in Customer',
              items: items.map(item => ({ name: item.name, qty: item.qty, price: item.price })),
              subtotal: Number(order?.subtotal ?? subtotal),
              discount: Number(order?.discount ?? discount),
              tax: Number(order?.tax ?? 0),
              total: Number(order?.total ?? total),
              paymentMethod: 'Cash',
              reference: order?.orderNumber,
              location,
              staff: user?.name || "Cafe",
              court: o.managedCourts.find(row => row.id === courtId)?.name
            },
            printTarget
          )
        } catch (printError: any) {
          receiptWarning = printError.message || 'Order saved; receipt printing failed.'
        }
      }
      setItems([]);
      setDiscount(0);
      setCustomer('');
      notify(receiptWarning || result?.message || `Order ${order?.orderNumber || ''} created.`)
    } catch (e: any) {
      printTarget?.close();
      notify(e.message || 'Could not create cafe order.')
    } finally {
      setBusy(false)
    }
  };

  return <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_390px]">
    <section className="min-w-0">
      <Card className="mb-4 p-4">
        <div className="flex flex-col gap-3 md:flex-row">
          <label className="relative flex-1">
            <Search className="absolute left-3 top-3.5 text-zawana-400" size={16} />
            <input
              className="w-full pl-10"
              aria-label="Search cafe menu"
              placeholder="Search coffee, food, drinks…"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
          </label>
          <SegmentedControl label="Menu category" value={category} onChange={setCategory}
            options={categories.map(value => ({ value, label: value }))} />
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {menu.map(item =>
          <button
            key={item.id}
            onClick={() => add(item)}
            className="overflow-hidden rounded-2xl border bg-white text-left transition hover:-translate-y-0.5 hover:border-zawana-gold hover:shadow-lg"
          >
            <div className="h-36 bg-zawana-50">
              {item.imageUrl ?
                <img
                  src={mediaImageSrc(item.imageUrl)}
                  alt={item.name}
                  className="h-full w-full object-cover"
                /> :
                <div className="grid h-full place-items-center text-xs font-bold text-zawana-400">Zawana Cafe</div>}
            </div>
            <div className="p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-zawana-gold">
                {item.category}
              </p>
              <b className="mt-1 block">{item.name}</b>
              <span className="mt-2 block text-sm font-black">{money(item.price)}</span>
            </div>
          </button>)}
      </div>

      {!menu.length &&
        <Card className="p-6">
          <p className="text-sm text-zawana-500">No menu items match that search.</p>
        </Card>}
    </section>

    <Card className="h-fit p-5 xl:sticky xl:top-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingCart size={18} />
          <h2 className="text-xl font-black">Current order</h2>
        </div>
        <Badge>{items.reduce((sum, item) => sum + item.qty, 0)} items</Badge>
      </div>

      <div className="mt-4 max-h-[32vh] space-y-2 overflow-y-auto">
        {items.map(item =>
          <div key={item.id} className="flex items-center gap-3 rounded-xl bg-zawana-50 p-2">
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-white">
              {item.imageUrl &&
                <img
                  src={mediaImageSrc(item.imageUrl)}
                  alt=""
                  className="h-full w-full object-cover"
                />}
            </div>
            <div className="min-w-0 flex-1">
              <b className="block truncate text-sm">{item.name}</b>
              <span className="text-xs text-zawana-500">{money(item.price)} each</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                aria-label={`Remove one ${item.name}`}
                className="grid h-8 w-8 place-items-center rounded-lg border bg-white"
                onClick={() => changeQty(item.id, -1)}
              >
                <Minus size={14} />
              </button>
              <b className="min-w-4 text-center">{item.qty}</b>
              <button
                aria-label={`Add one ${item.name}`}
                className="grid h-8 w-8 place-items-center rounded-lg border bg-white"
                onClick={() => changeQty(item.id, 1)}
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
        )}
        {!items.length &&
          <div className="rounded-xl border border-dashed p-8 text-center text-sm text-zawana-400">Select menu items to start an order.</div>}
      </div>

      <div className="mt-4 grid gap-3">
        <label className="text-[10px] font-black uppercase tracking-widest text-zawana-500">Order location<Select
            className="mt-1 w-full"
            value={location}
            onChange={event => {
              setLocation(event.target.value as (typeof CAFE_LOCATIONS)[number]);
              setCourtId('')
            }}
          >
            {CAFE_LOCATIONS.map(option =>
              <option key={option}>{option}</option>
            )}
          </Select>
        </label>
        {usesCourt &&
          <label className="text-[10px] font-black uppercase tracking-widest text-zawana-500">Court (optional)<Select
              className="mt-1 w-full"
              value={courtId}
              onChange={event => setCourtId(event.target.value)}
            >
              <option value="">Choose court</option>
              {o.managedCourts.map(court =>
                <option key={court.id} value={court.id}>
                  {court.name}
                </option>
              )}
            </Select>
          </label>}
        <input
          aria-label="Customer name"
          className="w-full"
          placeholder="Customer or table name"
          value={customer}
          onChange={event => setCustomer(event.target.value)}
        />
        <label className="text-[10px] font-black uppercase tracking-widest text-zawana-500">Discount<input
            className="mt-1 w-full"
            type="number"
            min="0"
            max={subtotal}
            value={discount || ''}
            onChange={event =>
              setDiscount(Math.min(subtotal, Math.max(0, Number(event.target.value))))
            }
          />
        </label>
      </div>

      <div className="mt-4 space-y-2 border-t pt-4 text-sm">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <b>{money(subtotal)}</b>
        </div>
        <div className="flex justify-between">
          <span>Discount</span>
          <b>âˆ’{money(discount)}</b>
        </div>
        <div className="flex justify-between text-xl font-black">
          <span>Total</span>
          <b>{money(total)}</b>
        </div>
      </div>

      <p className="mt-3 text-[11px] text-zawana-500">Confirm a manual/simulated payment when placing an order. No external charge is made.</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {CAFE_PAYMENT_METHODS.map(method =>
          <button
            key={method}
            onClick={() => setPaymentMethod(method)}
            className={`min-h-11 rounded-xl border px-2 text-[10px] font-black ${paymentMethod === method ? 'border-zawana-950 bg-zawana-950 text-white' : 'bg-white'}`}
          >
            {method.replace('_', ' ')}
          </button>
        )}
      </div>
      <Button
        disabled={!items.length || busy}
        className="mt-3 w-full"
        onClick={() => void checkout()}
      >
        {busy
          ? 'Saving order…'
          : paymentMethod === 'CASH'
            ? 'Record cash & send'
            : 'Confirm simulated payment & send'}
      </Button>
    </Card>
  </div>
}
