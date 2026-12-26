import { useState } from 'react';
import { ConfirmDialog, type ConfirmDialogProps } from './dialog';

type Question = Pick<ConfirmDialogProps, 'title' | 'confirmText' | 'description' | 'isDangerous'>;

export function useConfirmation() {
  const [pending, setPending] = useState<Question & { resolve: (ok: boolean) => void }>();
  function ask(question: Question) {
    return new Promise<boolean>(resolve => setPending({ ...question, resolve }));
  }
  function finish(ok: boolean) {
    setPending(undefined);
    pending.resolve(ok);
  }
  const confirmation = pending && (
    <ConfirmDialog {...pending} isOpen onCancel={() => finish(false)} onConfirm={() => finish(true)} />
  );
  return { ask, confirmation };
}
