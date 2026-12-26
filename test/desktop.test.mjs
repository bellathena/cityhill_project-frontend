import test from 'node:test';
import assert from 'node:assert/strict';
import { handleShortcut } from '../src/lib/shortcuts.ts';
import { reportError } from '../src/lib/financialReport.ts';

test('desktop shortcuts respect dialogs, disabled actions and key repetition with Thai keyboard layout', () => {
  let clicks = 0;
  let disabled = false;
  let dialog;
  const page = { querySelectorAll: selector => selector.includes('Control+s')
    ? [{ matches: () => disabled, click: () => clicks++ }] : [] };
  globalThis.document = { querySelector: selector => selector === 'main' ? page : dialog };
  const save = { ctrlKey: true, code: 'KeyS', key: 'ห', preventDefault() {} };
  try {
    handleShortcut(save);
    handleShortcut({ ...save, repeat: true });
    handleShortcut({ ...save, ctrlKey: false });
    handleShortcut({ ...save, ctrlKey: false, metaKey: true });
    disabled = true;
    handleShortcut(save);
    disabled = false;
    dialog = { querySelectorAll: () => [] };
    handleShortcut(save);
    assert.equal(clicks, 2);
  } finally { delete globalThis.document; }
});

test('report validation locates the first invalid row and field', () => {
  const date = '2026-12-23';
  const row = { date, description: 'R101', income: '300', expense: '' };
  const check = change => reportError({ startDate: date, endDate: date, items: [row, { ...row, ...change }] });
  assert.equal(check({ date: '2026-12-22' }).field, 'date');
  assert.equal(check({ description: '' }).row, 1);
  assert.equal(check({ description: '' }).field, 'description');
  assert.equal(check({ expense: '100' }).field, 'amount');
});
