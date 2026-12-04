import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Link, type To } from "react-router-dom";
import { IconButton } from "./Button.tsx";

export function WorkspaceBackButton({
  label, className, title, iconSize, iconClassName, children, ...action
}: {
  label: string;
  className?: string;
  title?: string;
  iconSize?: number;
  iconClassName?: string;
  children?: ReactNode;
} & ({ to: To } | { onBack: () => void })) {
  const size = iconSize ?? (iconClassName ? 24 : 20);
  const content = <><ArrowLeft size={size} className={iconClassName} aria-hidden="true" />{children}</>;
  if ("to" in action) {
    return <Link to={action.to} className={className} aria-label={label} title={title}>{content}</Link>;
  }
  return (
    <IconButton type="button" className={className} aria-label={label} title={title} onClick={action.onBack}>
      {content}
    </IconButton>
  );
}
