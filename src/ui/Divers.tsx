import { useState } from 'react';
import { formatVoix, parseVoix } from '../domain/format';
import { dateHeure } from '../domain/pv';
import { calculerVoix, LIBELLE_LIEN } from '../domain/rules';
import { PARAMETRES_PAR_DEFAUT, type LienSyndic, type ParametresJuridiques } from '../domain/types';
import { actions, store, useApp } from '../app/store';
import type { Etat } from '../app/db';
import { LIENS } from './Presence';
import { Alerte, ChampDiffere, Toggle, TopBar } from './kit';

// ---------------------------------------------------------------------------
// Copropriété : noms, lots, tantièmes, titulaires
// ---------------------------------------------------------------------------

export function EcranCopropriete({ etat }: { etat: Etat }) {
  const { copro } = etat;
  const rep = calculerVoix(copro, etat.ag?.parametres ?? PARAMETRES_PAR_DEFAUT);
  const verrou = !!etat.ag?.resolutions.some((r) => r.scrutins.some((s) => s.cloture));
  const [nouveau, setNouveau] = useState('');

  return (
    <>
      <TopBar titre="Copropriété" retour="/" />
      <main className="page">
        <section className="card">
          <ChampDiffere label="Nom du syndicat" valeur={copro.nom} onCommit={(v) => v.trim() && actions.renommerCopropriete(v.trim())} />
          <p className="small muted">Les noms saisis ici restent sur cet appareil (stockage local), ils ne sont envoyés nulle part.</p>
        </section>

        <span className="label">Copropriétaires</span>
        {copro.coproprietaires.map((cp) => {
          const v = rep.parCopro.get(cp.id);
          return (
            <section key={cp.id} className="card">
              <ChampDiffere label={v ? `Lots ${v.lots.map((l) => l.numero).join(', ')} · ${formatVoix(v.voix)} voix` : 'Sans lot (non membre)'} valeur={cp.nom}
                onCommit={(nom) => nom.trim() && actions.renommerCoproprietaire(cp.id, nom.trim())} />
              <label className="field">
                <span className="label">Lien avec le syndic (art. 22)</span>
                <select className="input" value={cp.lienSyndic} onChange={(e) => actions.setLienSyndic(cp.id, e.target.value as LienSyndic)}>
                  {LIENS.filter((l) => l !== 'syndic').map((l) => <option key={l} value={l}>{l === 'aucun' ? 'Aucun lien' : LIBELLE_LIEN[l]}</option>)}
                </select>
              </label>
            </section>
          );
        })}
        <section className="card">
          <label className="field">
            <span className="label">Ajouter un copropriétaire</span>
            <input className="input" value={nouveau} onChange={(e) => setNouveau(e.target.value)} placeholder="Nom" disabled={verrou} />
          </label>
          <button className="btn" disabled={!nouveau.trim() || verrou} onClick={() => { actions.ajouterCoproprietaire(nouveau.trim()); setNouveau(''); }}>Ajouter</button>
        </section>

        <span className="label">Lots et tantièmes</span>
        {verrou ? <Alerte c={{ niveau: 'info', message: 'Des votes sont clos : lots et tantièmes verrouillés jusqu’à la clôture de l’AG.', article: 'Intégrité du registre' }} /> : null}
        <section className="card">
          {copro.lots.map((l) => (
            <div key={l.id} className="stack" style={{ borderBottom: '1px solid var(--rule-2)', paddingBottom: 10 }}>
              <span className="label">Lot {l.numero}</span>
              <div className="row">
                <div className="grow">
                  <ChampDiffere label="Tantièmes" inputMode="decimal" valeur={formatVoix(l.tantiemes)} onCommit={(t) => {
                    const c = parseVoix(t);
                    if (c === null) store.toast('Tantièmes invalides (2 décimales maximum).', 'erreur');
                    else if (!verrou) actions.setTantiemes(l.id, c);
                  }} />
                </div>
                <label className="field grow">
                  <span className="label">Titulaire</span>
                  <select className="input" disabled={verrou} value={l.coproprietaireId} onChange={(e) => actions.setTitulaire(l.id, e.target.value)}>
                    {copro.coproprietaires.map((cp) => <option key={cp.id} value={cp.id}>{cp.nom}</option>)}
                  </select>
                </label>
              </div>
            </div>
          ))}
          <p className="small muted">Un copropriétaire titulaire de plusieurs lots cumule leurs voix et ne compte que pour un membre (art. 22 et 26).</p>
          <button className="btn" disabled={verrou} onClick={() => actions.ajouterLot(0, copro.coproprietaires[0]!.id)}>Ajouter un lot</button>
        </section>

        <section className="card">
          <span className="label">Total des voix du syndicat</span>
          <p className="mono">Somme des lots : {formatVoix(rep.totalLots)} · Base de l’AG : {formatVoix(rep.totalSeuils)}</p>
          <ChampDiffere label="Total déclaré au règlement (vide = somme des lots)" inputMode="decimal" valeur={copro.totalDeclare === null ? '' : formatVoix(copro.totalDeclare)}
            onCommit={(t) => {
              if (!t.trim()) return actions.setTotalDeclare(null);
              const c = parseVoix(t);
              if (c === null) store.toast('Total invalide.', 'erreur');
              else actions.setTotalDeclare(c);
            }} />
        </section>
      </main>
    </>
  );
}

// ---------------------------------------------------------------------------
// Journal
// ---------------------------------------------------------------------------

export function EcranJournal() {
  const { journal, anomalies } = useApp();
  const items = [...journal].reverse();
  return (
    <>
      <TopBar titre="Journal d’audit" retour="/" />
      <main className="page">
        {anomalies.length ? anomalies.map((a) => <Alerte key={a} c={{ niveau: 'erreur', message: a, article: 'Intégrité du journal' }} />) : (
          <Alerte c={{ niveau: 'ok', message: `${journal.length} événement${journal.length > 1 ? 's' : ''}, numérotation continue, horodatage chronologique.`, article: 'Journal en ajout seul' }} />
        )}
        {items.length === 0 ? <div className="empty">Aucune saisie pour l’instant.</div> : (
          <div className="card flat">
            {items.map((e) => (
              <div key={e.seq} className="journal-item">
                <div className="row between">
                  <span className="label">n° {e.seq} · {dateHeure(e.at)}</span>
                </div>
                <div>{e.libelle}</div>
                <div className="small muted">{e.auteur}</div>
              </div>
            ))}
          </div>
        )}
      </main>
    </>
  );
}

// ---------------------------------------------------------------------------
// Paramètres juridiques
// ---------------------------------------------------------------------------

export function EcranParametres({ etat }: { etat: Etat }) {
  const p = etat.ag?.parametres;
  if (!p) return <><TopBar titre="Paramètres juridiques" retour="/" /><main className="page"><div className="empty">Créez une AG pour régler ses paramètres.</div></main></>;
  const set = (x: Partial<ParametresJuridiques>) => actions.setParametres(x);
  return (
    <>
      <TopBar titre="Paramètres juridiques" retour="/ag" />
      <main className="page">
        <Alerte c={{ niveau: 'avertissement', message: 'Points d’interprétation à faire confirmer (Légifrance, avocat ou ANIL). Un vote déjà clos garde les paramètres en vigueur à sa clôture.', article: 'À confirmer' }} />
        <section className="card">
          <span className="label">Art. 17-1 A · Résolution amendée en séance</span>
          <Toggle checked={p.effetAmendementCorrespondance === 'tous_contre'} onChange={(v) => set({ effetAmendementCorrespondance: v ? 'tous_contre' : 'pour_defaillant' })}>
            {p.effetAmendementCorrespondance === 'tous_contre'
              ? 'Tous les votes par correspondance sont assimilés à « contre »'
              : 'Seuls les votes « pour » deviennent défaillants'}
          </Toggle>
        </section>
        <section className="card">
          <span className="label">Art. 17-1 A · Abstention par correspondance</span>
          <Toggle checked={p.abstentionCorrespondanceCommeContre} onChange={(v) => set({ abstentionCorrespondanceCommeContre: v })}>Comptée comme vote « contre »</Toggle>
        </section>
        <section className="card">
          <span className="label">Passerelles · vote par correspondance</span>
          <Toggle checked={p.reporterCorrespondanceSecondVote} onChange={(v) => set({ reporterCorrespondanceSecondVote: v })}>Reporter le vote par correspondance sur le second vote</Toggle>
        </section>
        <section className="card">
          <span className="label">Art. 26-1 puis 25-1 · cascade</span>
          <Toggle checked={p.cascade26Vers251} onChange={(v) => set({ cascade26Vers251: v })}>Le second vote à l’art. 25 peut ouvrir la passerelle 25-1 (troisième vote)</Toggle>
        </section>
        <section className="card">
          <span className="label">Art. 22 al. 2 · base des seuils</span>
          <Toggle checked={p.seuilsSurTotalReduit} onChange={(v) => set({ seuilsSurTotalReduit: v })}>Seuils calculés sur le total réduit (925,56) plutôt que déclaré (1 000)</Toggle>
          <p className="small muted">Pour le Nant, les 256 combinaisons de vote testées donnent le même résultat avec les deux bases.</p>
        </section>
      </main>
    </>
  );
}
