import { PLAY_UNITS, type PlayUnit } from '../types/play';

/** Offense / Defense / Special Teams switch, shared by the library, playbook and Learn screens. */
export function UnitTabs({
  value,
  onChange,
  label,
}: {
  value: PlayUnit;
  onChange: (unit: PlayUnit) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg bg-slate-900 p-0.5 ring-1 ring-white/10">
      {PLAY_UNITS.map((unit) => (
        <button
          key={unit.id}
          type="button"
          onClick={() => onChange(unit.id)}
          aria-pressed={value === unit.id}
          className={`flex-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition ${
            value === unit.id ? 'bg-emerald-400 text-slate-950 shadow' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {unit.label}
        </button>
      ))}
    </div>
  );
}
