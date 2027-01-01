import { MAX_READS, isEligibleReceiver, playReads, readColor, readName } from '../data/reads';
import { usePlayStore } from '../store/playStore';
import { playUnit } from '../types/play';

/** Choose which receiver the quarterback looks at first, second, and so on. */
export function ReadsEditor() {
  const play = usePlayStore((state) => state.play);
  const setRead = usePlayStore((state) => state.setRead);
  if (playUnit(play) !== 'offense') return null;

  const reads = playReads(play);
  const place = (id: string) => (reads.includes(id) ? reads.indexOf(id) : MAX_READS);
  const receivers = play.offense.filter((t) => isEligibleReceiver(t.id)).sort((a, b) => place(a.id) - place(b.id));

  return (
    <section aria-label="Receiver reads" className="mt-3">
      <h3 className="text-[13px] text-plum-400">{play.category === 'run' ? 'Ball carrier and reads' : 'Read order'} (sets the route colors)</h3>
      <ul className="mt-1 space-y-1">
        {receivers.map((track) => {
          const index = reads.indexOf(track.id);
          // A receiver who is not a read yet can also take the next free place.
          const places = Math.min(MAX_READS, reads.length + (index < 0 ? 1 : 0));
          return (
            <li key={track.id} className="flex items-center gap-2 text-[13px] font-semibold text-plum-200">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: readColor(reads, track.id) ?? '#ffffff' }}
              />
              <span className="w-9">{track.label}</span>
              <select
                aria-label={`${track.label} read`}
                value={index}
                onChange={(event) => setRead(track.id, Number(event.target.value) < 0 ? null : Number(event.target.value))}
                className="h-8 flex-1 rounded-md bg-plum-900 px-1.5 text-[13px] text-plum-100 ring-1 ring-white/10 outline-none focus:ring-gold-400/50"
              >
                <option value={-1}>Not a read</option>
                {Array.from({ length: places }, (_, i) => (
                  <option key={i} value={i}>
                    {readName(play, i)}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
