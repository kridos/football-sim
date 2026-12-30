import { useEffect } from 'react';
import { usePlayStore } from '../store/playStore';

/** Small toast for import / export results. Hides itself after 4 seconds. */
export function NoticeToast() {
  const notice = usePlayStore((state) => state.notice);
  const clearNotice = usePlayStore((state) => state.clearNotice);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => clearNotice(notice.id), 4000);
    return () => window.clearTimeout(timer);
  }, [notice, clearNotice]);

  if (!notice) return null;

  return (
    <div
      role={notice.kind === 'error' ? 'alert' : 'status'}
      className={`pointer-events-none absolute left-1/2 top-3 z-30 max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-lg px-3 py-1.5 text-xs font-medium shadow-xl ring-1 backdrop-blur ${
        notice.kind === 'error'
          ? 'bg-red-950/90 text-red-200 ring-red-500/40'
          : 'bg-emerald-950/90 text-emerald-200 ring-emerald-500/40'
      }`}
    >
      {notice.text}
    </div>
  );
}
