import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Store } from 'lucide-react';
import { Button } from './Button.tsx';
import { Spinner } from './Spinner.tsx';

export function LoadingSpinner({ label = 'Loading', fullPage = false, compact = false }: { label?: string; fullPage?: boolean; compact?: boolean }) {
  return <div role="status" className={`pos-loading${fullPage ? ' pos-loading-page' : compact ? ' pos-loading-compact' : ''}`}>
    {fullPage && <Store size={28} aria-hidden="true" />}
    <Spinner />
    <span className="sr-only">{label}</span>
  </div>;
}

export function SkeletonBlock({ className, solid = false }: { className?: string; solid?: boolean } = {}) {
  const style = solid ? 'block rounded bg-bg' : 'pos-skeleton';
  return <span className={className ? `${style} ${className}` : style} aria-hidden="true" />;
}

export function RefreshIndicator() {
  return <span className="pos-refresh" role="status"><Spinner /><span className="sr-only">Refreshing</span></span>;
}

export function SkeletonLayout({ as: Tag = 'div', label, className, pulse = false, children }: {
  as?: 'div' | 'article';
  label: string;
  className: string;
  pulse?: boolean;
  children: ReactNode;
}) {
  return <Tag className={pulse ? `${className} motion-safe:animate-pulse` : className} role="status">
    <span className="sr-only">{label}</span>
    {children}
  </Tag>;
}

export function ContentSkeleton({ label = 'Loading content', cards = 3 }: { label?: string; cards?: number }) {
  return <SkeletonLayout className="pos-skeleton-panel" label={label}>
    {Array.from({ length: cards }, (_, index) => <div className="pos-skeleton-card" key={index} aria-hidden="true"><SkeletonBlock /><SkeletonBlock /><SkeletonBlock /></div>)}
  </SkeletonLayout>;
}

/** Render inside a table body. The parent announces the table's loading state. */
export function TableSkeletonRows({ columns, rows = 6 }: { columns: number; rows?: number }) {
  return <>{Array.from({ length: rows }, (_, row) => (
    <tr key={row} aria-hidden="true">
      {Array.from({ length: columns }, (_, column) => <td key={column}><SkeletonBlock /></td>)}
    </tr>
  ))}</>;
}

export function AsyncError({ title, onRetry, children }: { title: string; onRetry?: (() => void) | undefined; children?: ReactNode }) {
  return <div className="pos-async-error">
    <p role="alert">{title}</p>
    <div>{onRetry && <Button type="button" onClick={onRetry}>Try again</Button>}{children}</div>
  </div>;
}

export function PendingButton(props: ButtonHTMLAttributes<HTMLButtonElement> & { pending: boolean }) {
  return <Button {...props} />;
}
