import ServiceIntro from '../components/ServiceIntro';
import { PreviewNotice } from '../components/PreviewNotice';

import { useState } from 'react';

import { Button, Card, Badge, Page } from '../components/UI';
import { classes } from '../data';
import '../context/AuthContext';
import '../context/AppContext';

import '../components/OptimizedImage';

export function Classes() {
  const [booked, setBooked] = useState<string[]>([]);
  return <Page title="Classes" eyebrow="Train together">
    <ServiceIntro image="gx-studio" label="MOVEMENT / COMMUNITY" title="Find your kind of movement." body="A studio for training together, finding your rhythm, and making progress." />
    <PreviewNotice>Sample classes and prices. Selections stay on this page; no reservation or waitlist request is sent.</PreviewNotice>
    <div className="grid gap-4 md:grid-cols-3">
      {classes.map(c =>
        <Card key={c.id} className="p-6">
          <div className="flex justify-between">
            <Badge>{c.level}</Badge>
            <span className="text-sm font-bold">{c.price.toLocaleString()} MMK</span>
          </div>
          <h3 className="mt-4 text-xl font-black">{c.title}</h3>
          <p className="mt-2 text-sm text-zawana-500">
            {c.coach} · {c.time} · {c.duration} min</p>
          <p className="mt-2 text-sm text-zawana-500">
            {c.booked}/{c.capacity} spots · {c.location}
          </p>
          <Button
            className="mt-5 w-full"
            disabled={c.booked >= c.capacity}
            onClick={() => setBooked(x => [...x, c.id])}
          >
            {booked.includes(c.id)
              ? 'Selected in preview'
              : c.booked >= c.capacity
                ? 'Preview full'
                : 'Preview class'}
          </Button>
        </Card>
      )}
    </div>
  </Page>
}
