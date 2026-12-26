export function focusInvalid() {
  requestAnimationFrame(() => {
    const scope = document.querySelector('[role="dialog"][data-state="open"]') ?? document.querySelector('main');
    const field = scope?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)');
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: 'center', inline: 'nearest' });
  });
}
