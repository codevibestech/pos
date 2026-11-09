const formFields = 'input:not([type=hidden], [type=button], [type=submit], [type=reset], [type=image], [readonly]), select, textarea:not([readonly]), button[role=combobox]';

/** Open natively so the browser remembers the trigger before moving focus. */
export function openFormDialog(dialog: HTMLDialogElement) {
  dialog.showModal();

  for (const field of dialog.querySelectorAll<HTMLElement>(formFields)) {
    if (field.tabIndex < 0 || field.matches(':disabled') || field.closest('[inert]')) continue;
    if (field.getClientRects().length === 0 || getComputedStyle(field).visibility !== 'visible') continue;

    field.focus();
    if (dialog.ownerDocument.activeElement === field) break;
  }
}
