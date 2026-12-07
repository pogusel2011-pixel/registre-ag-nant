import { useState } from 'react';
import { formatPart, formatVoix } from '../domain/format';
import { dateLongue } from '../domain/pv';
import { calculerVoix, controlerPouvoirs, nomCopro, participantsAG } from '../domain/rules';
import { PARAMETRES_PAR_DEFAUT } from '../domain/types';
import { nouvelleAG } from '../domain/seed';
import { actions, contexte, dernierScrutin, useApp } from '../app/store';
import type { Etat } from '../app/db';
import { Alerte, aller, Sheet, TopBar } from './kit';

export function Accueil({ etat }: { etat: Etat }) {
  const { copro, ag } = etat;
  const rep = calculerVoix(copro, ag?.parametres ?? PARAMETRES_PAR_DEFAUT);
  const alertes = controlerPouvoirs(copro, ag ?? nouvelleAG('apercu', '', copro), rep).filter(
    (c) => c.code === 'reduction_voix' || c.code === 'moitie_exacte' || c.code === 'total_incoherent',
  );
  const [creer, setCreer] = useState(false);
  const [date, setDate] = useState('2026-12-19');

  return (
    <>
      <TopBar titre="Registre des votes AG" droite={<button className="icon-btn" onClick={() => aller('/journal')}>Journal</button>} />
      <main className="page">
        <section className="stack">
          <span className="label">Syndicat des copropriétaires</span>
          <h2 className="titre">{copro.nom}</h2>
          <p className="muted">
            <span className="mono">{copro.lots.length}</span> lots · <span className="mono">{formatVoix(rep.totalReference)}</span> tantièmes ·{' '}
            <span className="mono">{formatVoix(rep.totalSeuils)}</span> voix en AG
          </p>
        </section>

        {ag ? <CarteAG etat={etat} /> : (
          <section className="card key">
            <span className="label">Assemblée générale</span>
            <p>Aucune assemblée en cours.</p>
            <button className="btn primary block" onClick={() => setCreer(true)}>Préparer une assemblée générale</button>
          </section>
        )}

        <section className="card">
          <div className="row between">
            <span className="label">Répartition des voix par lot</span>
            <span className="label">50 %</span>
          </div>
          <div className="repart">
            {copro.lots.map((l) => {
              const v = rep.parCopro.get(l.coproprietaireId);
              const reduit = v?.reduit && v.lots.length === 1;
              const voix = reduit ? v.voix : l.tantiemes;
              return (
                <div className="ligne" key={l.id}>
                  <span><span className="mono">Lot {l.numero}</span> · {nomCopro(copro, l.coproprietaireId)}</span>
                  <span className="mono">{formatVoix(voix)}{reduit ? <span className="muted small"> / {formatVoix(l.tantiemes)}</span> : null}</span>
                  <div className="bar" aria-hidden="true">
                    {reduit ? <div className="fill brut" style={{ width: `${(l.tantiemes / rep.totalReference) * 100}%` }} /> : null}
                    <div className="fill" style={{ width: `${(voix / rep.totalReference) * 100}%` }} />
                    <div className="mid" />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="small muted">Barres sur {formatVoix(rep.totalReference)} tantièmes. Bleu pâle : tantièmes avant réduction.</p>
          <button className="linkbtn" onClick={() => aller('/copropriete')}>Lots, copropriétaires et syndic</button>
        </section>

        {alertes.map((a) => <Alerte key={a.code + a.message} c={a} />)}

        <section className="stack">
          <span className="label">Assemblées clôturées</span>
          {etat.historique.length === 0 ? (
            <div className="empty">Aucune assemblée clôturée pour l’instant.</div>
          ) : (
            <div className="card flat">
              <ul className="odj">
                {etat.historique.map((h, i) => (
                  <li key={h.ag.id}>
                    <button className="item" onClick={() => aller(`/historique/${i}`)}>
                      <span className="num">{i + 1}</span>
                      <span><span className="int">AG du {dateLongue(h.ag.date)}</span><br /><span className="small muted">{h.ag.resolutions.length} résolutions</span></span>
                      <span className="chip">PV</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </main>

      <Sheet ouvert={creer} onClose={() => setCreer(false)} titre="Nouvelle assemblée générale">
        <label className="field">
          <span className="label">Date de l’AG</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <p className="small muted">L’ordre du jour est prérempli avec 6 résolutions modèles, modifiables.</p>
        <button className="btn primary block" onClick={() => { actions.creerAG(date); setCreer(false); aller('/ag'); }} disabled={!date}>Créer l’AG</button>
      </Sheet>
    </>
  );
}

function CarteAG({ etat }: { etat: Etat }) {
  const c = contexte(etat.copro, etat.ag!);
  const participants = participantsAG(c.copro, c.ag, c.rep);
  const voix = participants.reduce((s, id) => s + (c.rep.parCopro.get(id)?.voix ?? 0), 0);
  const clos = c.ag.resolutions.filter((r) => dernierScrutin(r).cloture).length;
  return (
    <section className="card key">
      <div className="row between">
        <span className="label">AG en cours</span>
        <span className="chip blue">{c.ag.statut === 'preparation' ? 'Préparation' : 'En séance'}</span>
      </div>
      <h3 className="titre">AG du {dateLongue(c.ag.date)}</h3>
      <div className="row between small">
        <span className="muted">Participants</span>
        <span className="mono">{participants.length} / {c.rep.nbMembres} · {formatVoix(voix)} voix ({formatPart(voix, c.rep.totalSeuils)})</span>
      </div>
      <div className="row between small">
        <span className="muted">Votes clos</span>
        <span className="mono">{clos} / {c.ag.resolutions.length}</span>
      </div>
      <div className="row between small">
        <span className="muted">Procès-verbal</span>
        <span>{c.ag.pvGenereLe ? 'Projet exporté' : 'Non généré'}</span>
      </div>
      {c.bloque ? <Alerte c={{ niveau: 'erreur', message: 'Contrôle des pouvoirs : erreur bloquante à corriger.', article: 'Art. 22 loi 1965' }} /> : null}
      <button className="btn primary block" onClick={() => aller('/ag')}>Ouvrir l’AG</button>
    </section>
  );
}

export function useEtat() {
  return useApp().etat!;
}
