import type { ReactNode } from 'react';

const BUTTON = 'flex h-10 shrink-0 items-center justify-center rounded-md px-4 text-sm font-semibold transition-colors';
/** One gold button per screen: the thing most people came to do. */
export const PRIMARY = `${BUTTON} bg-gold-400 text-plum-950 hover:bg-gold-300`;
export const SECONDARY = `${BUTTON} bg-plum-800 text-plum-50 hover:bg-plum-700`;
export const QUIET = `${BUTTON} text-plum-200 hover:bg-plum-800 hover:text-white`;
export const SELECT = 'h-10 min-w-0 rounded-md bg-plum-800 px-3 text-sm font-semibold text-plum-50 hover:bg-plum-700';

/** A key on the keyboard, next to what it does. */
export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-grid h-7 min-w-7 place-items-center rounded border-b-2 border-plum-300 bg-plum-50 px-1.5 font-sans text-xs font-bold text-plum-950">
      {children}
    </kbd>
  );
}

/** A small set of choices where exactly one is on. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-md bg-plum-800 p-1">
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          disabled={disabled}
          onClick={() => onChange(id)}
          className={`h-8 flex-1 whitespace-nowrap rounded px-3 disabled:cursor-not-allowed disabled:opacity-50 text-sm font-semibold transition-colors ${
            value === id ? 'bg-plum-50 text-plum-950' : 'text-plum-200 hover:text-white'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
