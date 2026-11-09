import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Store } from 'lucide-react';

export function LoadingSpinner({ label = 'Loading', fullPage = false }: { label?: string; fullPage?: boolean }) {
  return <div role="status" className={`pos-loading${fullPage ? ' pos-loading-page' : ''}`}>
    {fullPage && <Store size={28} aria-hidden="true" />}
    <span className="pos-spinner" aria-hidden="true" />
    <span className="sr-only">{label}</span>
  </div>;
}

export function SkeletonBlock() {
  return <span className="pos-skeleton" aria-hidden="true" />;
}

export function RefreshIndicator() {
  return <span className="pos-refresh" role="status"><span className="pos-spinner" aria-hidden="true" /><span className="sr-only">Refreshing</span></span>;
}

export function ContentSkeleton({ label = 'Loading content', cards = 3 }: { label?: string; cards?: number }) {
  return <div className="pos-skeleton-panel" role="status">
    <span className="sr-only">{label}</span>
    {Array.from({ length: cards }, (_, index) => <div className="pos-skeleton-card" key={index} aria-hidden="true"><SkeletonBlock /><SkeletonBlock /><SkeletonBlock /></div>)}
  </div>;
}

export function AsyncError({ title, onRetry, children }: { title: string; onRetry?: (() => void) | undefined; children?: ReactNode }) {
  return <div className="pos-async-error">
    <p role="alert">{title}</p>
    <div>{onRetry && <button type="button" onClick={onRetry}>Try again</button>}{children}</div>
  </div>;
}

export function PendingButton({ pending, disabled, className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { pending: boolean }) {
  return <button {...props} className={`${className} pos-pending-button`} disabled={disabled || pending} aria-busy={pending || undefined}>
    <span className="pos-pending-label">{children}</span>
    {pending && <span className="pos-spinner" aria-hidden="true" />}
  </button>;
}
