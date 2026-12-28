import type { ReactNode } from 'react';
import { Badge } from './UI';

export function PreviewNotice({ children }: { children: ReactNode }) {
  return (
    <aside aria-label="Service preview" className="mb-6 flex flex-col gap-3 rounded-2xl border border-zawana-gold/30 bg-zawana-gold/5 p-4 sm:flex-row sm:items-center">
      <span className="shrink-0"><Badge>Preview</Badge></span>
      <p className="text-sm leading-6 text-zawana-600">{children}</p>
    </aside>
  );
}
