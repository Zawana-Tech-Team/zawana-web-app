import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import './portal-summary.css';

export type PortalMetric = {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  action?: { href: string; label: string };
  icon: LucideIcon;
  tone?: 'primary' | 'success' | 'warning';
};

export function PortalSummaryCards({ metrics, label, itemClassName = '' }: {
  metrics: PortalMetric[];
  label: string;
  itemClassName?: string;
}) {
  return <dl className="portal-summary-grid" aria-label={label}>
    {metrics.map(({ label: title, value, note, action, icon: Icon, tone }) =>
      <div className={`portal-summary-card ${itemClassName}`} data-tone={tone || 'neutral'} key={title}>
        <dt><span>{title}</span><Icon size={18} strokeWidth={1.7} aria-hidden="true" /></dt>
        <dd>{value}</dd>
        {note && <dd className="portal-summary-note">{note}</dd>}
        {action && <dd className="portal-summary-action"><Link to={action.href}>{action.label}</Link></dd>}
      </div>,
    )}
  </dl>;
}
