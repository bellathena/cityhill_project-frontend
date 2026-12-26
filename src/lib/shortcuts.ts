// Route shortcuts through the visible button so validation and disabled states stay identical.
export function handleShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)) return;
  const key = event.code === 'KeyS' ? 's' : event.code === 'KeyP' ? 'p' : event.key.toLowerCase();
  if (key !== 's' && key !== 'p') return;
  const dialog = document.querySelector('[role="dialog"][data-state="open"]:not([aria-hidden="true"])');
  const scope = dialog ?? document.querySelector('main');
  const buttons = scope?.querySelectorAll<HTMLButtonElement>(`button[aria-keyshortcuts~="Control+${key}"]`);
  if (dialog || buttons?.length) event.preventDefault();
  if (!event.repeat && buttons?.length === 1 && !buttons[0].matches(':disabled')) buttons[0].click();
}
