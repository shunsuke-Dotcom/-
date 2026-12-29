import { useEffect, useRef, type ReactNode } from "react";

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet">
        <header><h2>{title}</h2><button className="quiet" onClick={onClose}>閉じる</button></header>
        {children}
      </div>
    </dialog>
  );
}

export function Amount({ id, label, value, max, step = 1, unit, onChange }: { id: string; label: string; value: number; max: number; step?: number; unit: string; onChange: (n: number) => void }) {
  const set = (n: number) => onChange(Math.max(0, Math.min(max, Math.round(n))));
  return (
    <div className="amount">
      <label htmlFor={id}>{label}<b>{value.toLocaleString("ja-JP")}{unit}</b></label>
      <div>
        <button onClick={() => set(value - step)} aria-label={`${label}を減らす`} disabled={value <= 0}>−</button>
        <input id={id} type="range" min={0} max={max} value={value} disabled={max === 0} onChange={(e) => set(Number(e.target.value))} />
        <button onClick={() => set(value + step)} aria-label={`${label}を増やす`} disabled={value >= max}>＋</button>
        <button onClick={() => set(max)} disabled={value >= max}>最大</button>
      </div>
    </div>
  );
}
