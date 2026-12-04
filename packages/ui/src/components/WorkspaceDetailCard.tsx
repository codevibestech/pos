import type { ReactNode } from "react";
import "./workspace-detail-card.css";

export function WorkspaceDetailCard({ title, titleLevel = 2, icon, label, className, children }: {
  title?: string;
  titleLevel?: 2 | 3;
  icon?: ReactNode;
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  const Heading = titleLevel === 3 ? "h3" : "h2";
  return (
    <section className={["workspace-detail-card", className].filter(Boolean).join(" ")} aria-label={label}>
      {title && <Heading className="workspace-detail-card-title">{icon && <span aria-hidden="true">{icon}</span>}{title}</Heading>}
      {children}
    </section>
  );
}

export function WorkspaceDetailValues({ items, columns = 2 }: {
  items: readonly (readonly [string, ReactNode])[];
  columns?: 1 | 2;
}) {
  return (
    <dl className="workspace-detail-values" data-columns={columns}>
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value === "" ? "—" : value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
