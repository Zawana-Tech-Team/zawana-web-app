import { ShoppingBag} from 'lucide-react';
import { useState } from 'react';
import { Button, Card, Page} from '../components/UI';
import { products} from '../data';
import { PreviewNotice } from '../components/PreviewNotice';


export function Store() {
  const [itemCount, setItemCount] = useState(0);
  return <Page
    title="Zawana store"
    eyebrow={`${itemCount} ${itemCount === 1 ? 'item' : 'items'} in preview basket`}
    actions={
      <Button variant="secondary">
        <ShoppingBag size={16} className="mr-2 inline" /> Preview basket</Button>
    }
  >
    <PreviewNotice>Sample products and prices. This preview basket resets when you leave this page or reload the app; it does not place an order or reserve stock.</PreviewNotice>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {products.map(p =>
        <Card key={p.id} className="overflow-hidden">
          <div className="grid h-48 place-items-center bg-zawana-950/4 text-zawana-950/25"><ShoppingBag size={54} strokeWidth={1} aria-hidden="true" /></div>
          <div className="p-5">
            <p className="text-xs text-zawana-500">{p.category}</p>
            <h3 className="mt-1 font-black">{p.name}</h3>
            <p className="mt-2 text-sm text-zawana-500">{p.description}</p>
            <div className="mt-5 flex items-center justify-between">
              <b>{p.price.toLocaleString()} MMK</b>
              <Button onClick={() => setItemCount(count => count + 1)}>Add to preview</Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  </Page>
}
