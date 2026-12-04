import type { ComponentProps, ReactNode } from "react";

export function WorkspaceTitle(props: ComponentProps<"h1">) {
  return <h1 {...props} />;
}

export function WorkspaceHeader({
  title,
  titleId,
  titleLevel = 1,
  className,
  titleClassName,
  headingClassName,
  groupHeading = false,
  leading,
  badge,
  renderHeading,
  actions,
  actionsClassName,
  groupActions = false,
}: {
  title: ReactNode;
  titleId?: string;
  titleLevel?: 1 | 2;
  className?: string;
  titleClassName?: string;
  headingClassName?: string;
  groupHeading?: boolean;
  leading?: ReactNode;
  badge?: ReactNode;
  renderHeading?: (heading: ReactNode) => ReactNode;
  actions?: ReactNode;
  actionsClassName?: string;
  groupActions?: boolean;
}) {
  const Title = titleLevel === 2 ? "h2" : WorkspaceTitle;
  const heading = (
    <>
      {leading}
      <Title id={titleId} className={titleClassName}>{title}</Title>
      {badge}
    </>
  );
  const headingContent = renderHeading
    ? renderHeading(heading)
    : groupHeading || headingClassName
      ? <div className={headingClassName}>{heading}</div>
      : heading;
  return (
    <header className={className}>
      {headingContent}
      {groupActions || actionsClassName ? <div className={actionsClassName}>{actions}</div> : actions}
    </header>
  );
}
