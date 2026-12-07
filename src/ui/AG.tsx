import { useState } from 'react';
import { dateLongue } from '../domain/pv';
import { AIDE_MAJORITE, LIBELLE_STATUT, libelleMajorite, participantsAG, type StatutResolution } from '../domain/rules';
import type { Majorite } from '../domain/types';
import { actions, contexte, dernierScrutin, statutDe } from '../app/store';
import type { Etat } from '../app/db';
import { Alerte, aller, ChampDiffere, Sheet, TopBar } from './kit';

export const MAJORITES: { v: Majorite; l: string }[] = [
  { v: 'art24', l: 'Art. 24' },
  { v: 'art25', l: 'Art. 25' },
  { v: 'art26', l: 'Art. 26' },
  { v: 'unanimite', l: 'Unanimité' },
];

export function ChipStatut({ s }: { s: StatutResolution }) {
  return <span className={`chip st-${s}`}>{LIBELLE_STATUT[s]}</span>;
}

export function Etapes({ actuelle, etat }: { actuelle: 1 | 2 | 3; etat: Etat }) {
  const c = contexte(etat.copro, etat.ag!);
  const presence = participantsAG(c.copro, c.ag, c.rep).length > 0;
  const tousClos = c.ag.resolutions.every((r) => dernierScrutin(r).cloture);
  const premier = c.ag.resolutions.find((r) => !dernierScrutin(r).cloture) ?? c.ag.resolutions[0];
  const items = [
    { n: 1, t: 'Présence', done: presence && !c.bloque, go: '/presence' },
    { n: 2, t: 'Votes', done: tousClos, go: premier ? `/vote/${premier.id}` : '/ag' },
    { n: 3, t: 'PV', done: !!c.ag.pvGenereLe, go: '/pv' },
  ];
  return (
    <nav className="steps" aria-label="Étapes de l’AG">
      {items.map((i) => (
        <button key={i.n} className={`step${i.done ? ' done' : ''}${actuelle === i.n ? ' current' : ''}`} onClick={() => aller(i.go)} aria-current={actuelle === i.n ? 'step' : undefined}>
          <span className="n">{i.done ? '✓ ' : ''}ÉTAPE {i.n}</span>
          <span className="t">{i.t}</span>
        </button>
      ))}
    </nav>
  );
}

export function EcranAG({ etat }: { etat: Etat }) {
  const c = contexte(etat.copro, etat.ag!);
  const [ajout, setAjout] = useState(false);
  const [edition, setEdition] = useState<string | null>(null);
  const [intitule, setIntitule] = useState('');
  const [majorite, setMajorite] = useState<Majorite>('art24');
  const res = c.ag.resolutions.find((r) => r.id === edition);

  return (
    <>
      <TopBar titre={`AG du ${dateLongue(c.ag.date)}`} retour="/" />
      <main className="page">
        <Etapes actuelle={2} etat={etat} />
        {c.bloque ? <Alerte c={{ niveau: 'erreur', message: 'Erreur bloquante au contrôle des pouvoirs : les votes sont suspendus.', article: 'Art. 22 loi 1965' }} /> : null}

        <section className="card">
          <ChampDiffere label="Lieu de la réunion" valeur={c.ag.lieu} placeholder="Adresse de la réunion" onCommit={(v) => actions.majInfosAG({ lieu: v })} />
          <ChampDiffere label="Date" type="date" valeur={c.ag.date} onCommit={(v) => v && actions.majInfosAG({ date: v })} />
          <ChampDiffere label="Saisie effectuée par (journal)" valeur={etat.auteur} onCommit={(v) => actions.setAuteur(v)} />
        </section>

        <section className="stack">
          <div className="row between">
            <span className="label">Ordre du jour</span>
            <button className="btn small" onClick={() => { setIntitule(''); setMajorite('art24'); setAjout(true); }}>Ajouter</button>
          </div>
          <div className="card flat">
            <ul className="odj">
              {c.ag.resolutions.map((r) => {
                const st = statutDe(c, r);
                return (
                  <li key={r.id}>
                    <button className="item" onClick={() => aller(dernierScrutin(r).cloture ? `/resultat/${r.id}` : `/vote/${r.id}`)}>
                      <span className="num">{String(r.numero).padStart(2, '0')}</span>
                      <span>
                        <span className="int">{r.intitule}</span><br />
                        <span className="small muted">{libelleMajorite(r.majorite)}{r.scrutins.length > 1 ? ` · ${r.scrutins.length} votes` : ''}</span>
                      </span>
                      <ChipStatut s={st} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="small muted">Pour modifier une résolution non votée : <button className="linkbtn" onClick={() => setEdition(c.ag.resolutions.find((r) => !r.scrutins.some((s) => s.cloture))?.id ?? null)}>modifier l’ordre du jour</button></p>
        </section>

        <section className="row">
          <button className="btn grow" onClick={() => aller('/presence')}>Feuille de présence</button>
          <button className="btn grow" onClick={() => aller('/pv')}>Procès-verbal</button>
        </section>
        <button className="linkbtn" onClick={() => aller('/parametres')}>Paramètres juridiques (points à confirmer)</button>
      </main>

      <Sheet ouvert={ajout} onClose={() => setAjout(false)} titre="Ajouter une résolution">
        <label className="field">
          <span className="label">Intitulé</span>
          <textarea className="input" value={intitule} onChange={(e) => setIntitule(e.target.value)} placeholder="Ex. : Ravalement de la façade nord" />
        </label>
        <ChoixMajorite valeur={majorite} onChange={setMajorite} />
        <button className="btn primary block" disabled={!intitule.trim()} onClick={() => { actions.ajouterResolution(intitule, majorite); setAjout(false); }}>Ajouter à l’ordre du jour</button>
      </Sheet>

      <Sheet ouvert={!!edition} onClose={() => setEdition(null)} titre="Modifier l’ordre du jour">
        <label className="field">
          <span className="label">Résolution</span>
          <select className="input" value={edition ?? ''} onChange={(e) => setEdition(e.target.value)}>
            {c.ag.resolutions.map((r) => <option key={r.id} value={r.id}>{r.numero}. {r.intitule}</option>)}
          </select>
        </label>
        {res ? (
          <>
            <ChampDiffere label="Intitulé" valeur={res.intitule} onCommit={(v) => actions.modifierResolution(res.id, { intitule: v })} />
            <ChoixMajorite valeur={res.majorite} onChange={(m) => actions.modifierResolution(res.id, { majorite: m })} />
            <button className="btn danger block" onClick={() => { if (confirm(`Supprimer la résolution ${res.numero} ?`)) { actions.supprimerResolution(res.id); setEdition(null); } }}>Supprimer cette résolution</button>
          </>
        ) : null}
      </Sheet>
    </>
  );
}

export function ChoixMajorite({ valeur, onChange }: { valeur: Majorite; onChange: (m: Majorite) => void }) {
  const a = AIDE_MAJORITE[valeur];
  return (
    <div className="field">
      <span className="label">Majorité requise</span>
      <div className="seg wrap" role="radiogroup" aria-label="Majorité">
        {MAJORITES.map((m) => (
          <button key={m.v} type="button" role="radio" aria-checked={valeur === m.v} aria-pressed={valeur === m.v} onClick={() => onChange(m.v)}>{m.l}</button>
        ))}
      </div>
      <p className="small muted"><strong>{a.libelle}</strong> ({a.article}). {a.regle}</p>
    </div>
  );
}
