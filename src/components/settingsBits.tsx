import React from 'react';

/** The pieces every settings card is made of, so that one looks and works like the next. */
export const Choice = <T extends string | number>({ label, value, options, onPick, note }: { label: string; value: T; options: readonly (readonly [T, string])[]; onPick: (v: T) => void; note?: string }) => (
  <div role="radiogroup" aria-label={label} className="st-choice">
    <span>{label}</span>
    <div style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map(([id, text]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onPick(id)}>{text}</button>
      ))}
    </div>
    {note && <p>{note}</p>}
  </div>
);

export const Switch: React.FC<{ label: string; note?: string; on: boolean; onChange: (on: boolean) => void }> = ({ label, note, on, onChange }) => (
  <button type="button" role="switch" aria-checked={on} className="st-switch" onClick={() => onChange(!on)}>
    <span>{label}{note && <small>{note}</small>}</span>
    <i />
  </button>
);

export const Slider: React.FC<{ label: string; value: number; min?: number; max?: number; step?: number; shown: string; off?: boolean; onChange: (v: number) => void }> = ({ label, value, min = 0, max = 1, step = 0.05, shown, off, onChange }) => (
  <label className={`st-slider ${off ? 'off' : ''}`}>
    <span>{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} disabled={off} onChange={(e) => onChange(Number(e.target.value))} />
    <b>{shown}</b>
  </label>
);

export const Card: React.FC<{ title?: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="st-card clay-card-soft">
    {title && <h2>{title}</h2>}
    {children}
  </section>
);
