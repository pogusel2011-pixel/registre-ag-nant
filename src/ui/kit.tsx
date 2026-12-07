import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Controle } from '../domain/rules';
import { useApp } from '../app/store';

// ---------------------------------------------------------------------------
// Routage par ancre (#/vote/r3) — fonctionne hors-ligne et sous n'importe quel chemin.
// ---------------------------------------------------------------------------

const lireHash = () => window.location.hash.replace(/^#/, '') || '/';
const abonnerHash = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

export function useRoute(): string[] {
  const h = useSyncExternalStore(abonnerHash, lireHash);
  return h.split('/').filter(Boolean);
}

export function aller(chemin: string) {
  window.location.hash = chemin;
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------------------

export function TopBar({ titre, retour, droite }: { titre: string; retour?: string; droite?: ReactNode }) {
  return (
    <header className="topbar">
      {retour !== undefined ? (
        <button className="icon-btn" onClick={() => aller(retour)} aria-label="Retour">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4 6.5 10l6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      ) : null}
      <h1>{titre}</h1>
      {droite}
    </header>
  );
}

export function Seg<T extends string>({ valeur, options, onChange, label, wrap }: {
  valeur: T;
  options: { v: T; l: string }[];
  onChange: (v: T) => void;
  label: string;
  wrap?: boolean;
}) {
  return (
    <div className={`seg${wrap ? ' wrap' : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" aria-pressed={valeur === o.v} onClick={() => onChange(o.v)}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className="toggle" style={disabled ? { opacity: 0.55 } : undefined}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" aria-hidden="true" />
      <span className="grow">{children}</span>
    </label>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export function Alerte({ c }: { c: Pick<Controle, 'niveau' | 'message' | 'article'> }) {
  return (
    <div className={`alert ${c.niveau}`} role={c.niveau === 'erreur' ? 'alert' : undefined}>
      <span className="dot" aria-hidden="true" />
      <div>
        {c.message}
        <span className="art">{c.article}</span>
      </div>
    </div>
  );
}

export function Sheet({ ouvert, onClose, titre, children }: { ouvert: boolean; onClose: () => void; titre: string; children: ReactNode }) {
  useEffect(() => {
    if (!ouvert) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [ouvert, onClose]);
  if (!ouvert) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={titre} onClick={(e) => e.stopPropagation()}>
        <div className="row between">
          <h3 className="titre">{titre}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer">Fermer</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.niveau}`}>{t.texte}</div>
      ))}
    </div>
  );
}

/** Champ texte qui n'enregistre qu'à la sortie (évite une entrée de journal par frappe). */
export function ChampDiffere({ valeur, onCommit, label, placeholder, type = 'text', inputMode }: {
  valeur: string;
  onCommit: (v: string) => void;
  label: string;
  placeholder?: string;
  type?: string;
  inputMode?: 'decimal' | 'text';
}) {
  const [v, setV] = useState(valeur);
  useEffect(() => setV(valeur), [valeur]);
  return (
    <label className="field">
      <span className="label">{label}</span>
      <input
        className="input"
        type={type}
        inputMode={inputMode}
        value={v}
        placeholder={placeholder}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v !== valeur && onCommit(v)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
    </label>
  );
}
