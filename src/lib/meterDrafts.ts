export interface ReadingDraft {
  value: string;
  previous: string;
  base: string;
}

const key = 'cityhill:meter-drafts:v1';

export function readDrafts(): Record<string, ReadingDraft> {
  try {
    const entries = Object.entries<ReadingDraft>(JSON.parse(sessionStorage.getItem(key) || '{}'));
    return Object.fromEntries(entries.filter(([id, d]) =>
      /^\d+:\d+:\d+$/.test(id) && typeof d?.value === 'string' &&
      typeof d.previous === 'string' && typeof d.base === 'string'
    ).map(([id, { value, previous, base }]) => [id, { value, previous, base }]));
  } catch { return {}; }
}

export function storeDrafts(drafts: Record<string, ReadingDraft>) {
  try {
    if (Object.keys(drafts).length) {
      const entries = Object.entries(drafts).map(([id, { value, previous, base }]) => [id, { value, previous, base }]);
      sessionStorage.setItem(key, JSON.stringify(Object.fromEntries(entries)));
    } else sessionStorage.removeItem(key);
    return true;
  } catch { return false; }
}

export function draftMonth(key: string) {
  const period = Number(key.split(':')[2]) - 1;
  return { year: Math.floor(period / 12), monthIndex: period % 12 };
}
