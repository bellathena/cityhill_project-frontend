export function Loading({ label = 'กำลังโหลดข้อมูล…' }: { label?: string }) {
  return (
    <div role="status" className="space-y-4 rounded-xl bg-white p-6 text-center text-slate-600">
      {label}
      <div aria-hidden="true" className="mt-4 space-y-3 motion-safe:animate-pulse">
        {[1, 2, 3].map(i => <div key={i} className="h-8 rounded-md bg-slate-100" />)}
      </div>
    </div>
  );
}
