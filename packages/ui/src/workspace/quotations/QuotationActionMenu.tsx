import { Copy, History, Pencil, Trash2 } from 'lucide-react';
import { ActionMenu, type ActionMenuItem } from '../../components/ActionMenu.tsx';

export function QuotationActionMenu({ label, title, triggerClassName, onEdit, onHistory, onDuplicate, onDelete }: {
  label: string;
  title?: string;
  triggerClassName?: string;
  onEdit?: (() => void) | undefined;
  onHistory: () => void;
  onDuplicate?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
}) {
  const actions: ActionMenuItem[] = [];
  if (onEdit) actions.push({ label: 'Edit', icon: <Pencil size={15} />, onClick: onEdit });
  actions.push(
    { label: 'Edit History', icon: <History size={15} />, onClick: onHistory },
  );
  if (onDuplicate) actions.push({ label: 'Duplicate', icon: <Copy size={15} />, onClick: onDuplicate });
  if (onDelete) actions.push({ label: 'Delete', icon: <Trash2 size={15} />, danger: true, onClick: onDelete });
  return <ActionMenu label={label} title={title ?? label} {...(triggerClassName && { triggerClassName })} actions={actions} />;
}
