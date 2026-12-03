import { useEffect, useState } from 'react';

export function Segmented<T extends string>({
  options,
  value,
  choose,
  label,
}: {
  options: readonly (readonly [T, string])[];
  value: T;
  choose: (next: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => choose(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}

export function Confirm({
  label,
  sure = 'sure?',
  act,
  disabled = false,
  className = 'chip-button',
}: {
  label: string;
  sure?: string;
  act: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) {
      return;
    }
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <button
      type="button"
      className={className}
      data-armed={armed || undefined}
      disabled={disabled}
      onClick={() => {
        setArmed(!armed);
        if (armed) {
          act();
        }
      }}
    >
      {armed ? sure : label}
    </button>
  );
}

export function moved<T>(items: T[], from: number, to: number) {
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
