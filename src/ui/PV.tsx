import { genererPV, type PVDocument } from '../domain/pv';
import type { AssembleeGenerale, Copropriete } from '../domain/types';
import { actions, dernierScrutin } from '../app/store';
import type { Etat } from '../app/db';
import { Etapes } from './AG';
import { Alerte, aller, TopBar } from './kit';

export function DocumentPV({ pv }: { pv: PVDocument }) {
  return (
    <article className="pv">
      <div className="projet">{pv.projet}</div>
      <div className="centre label">{pv.copropriete}</div>
      <h2>{pv.titre}</h2>
      <p className="centre" style={{ marginBottom: 14 }}>Lieu : {pv.lieu}</p>
      <p>Président de séance : {pv.president}<br />Secrétaire de séance : {pv.secretaire}<br />Syndic : {pv.syndic}</p>

      <h3>Feuille de présence</h3>
      <p>{pv.participation}</p>
      {pv.reduction ? <p style={{ fontStyle: 'italic', marginTop: 6 }}>{pv.reduction}</p> : null}
      <table>
        <thead><tr><th>Lots</th><th>Copropriétaire</th><th>Voix</th><th>Participation</th></tr></thead>
        <tbody>
          {pv.presence.map((l) => (
            <tr key={l.lots}><td>{l.lots}</td><td>{l.nom}</td><td className="mono" style={{ whiteSpace: 'nowrap' }}>{l.voix}</td><td>{l.mode}{l.emarge ? ' · émargé' : ''}</td></tr>
          ))}
        </tbody>
      </table>

      {pv.scrutins.map((s) => (
        <section key={s.numero}>
          <h3>Résolution n° {s.numero} — {s.intitule}</h3>
          {s.secondVote ? <p style={{ fontStyle: 'italic' }}>{s.secondVote}</p> : null}
          <p>Majorité applicable : {s.majorite} — {s.article}.</p>
          {s.amendee ? <p style={{ fontStyle: 'italic' }}>Résolution amendée en séance.</p> : null}
          {s.blocs.map((b) => (
            <div key={b.libelle}>
              <h4>{b.libelle} — {b.voix} voix</h4>
              <p style={{ fontSize: 14 }}>{b.votants.length ? b.votants.map((v) => `${v.nom} (${v.voix}${v.detail ? ` — ${v.detail}` : ''})`).join(' ; ') : 'Néant'}</p>
            </div>
          ))}
          <p style={{ marginTop: 8 }}><span className={`res ${s.resultat}`}>Résolution {s.resultat.toLowerCase()}.</span> {s.motif}</p>
          {s.passerelle ? <p style={{ fontStyle: 'italic' }}>{s.passerelle}</p> : null}
        </section>
      ))}

      <div className="sign">
        <div>Le président de séance<br />{pv.president}</div>
        <div>Le secrétaire de séance<br />{pv.secretaire}</div>
      </div>
      <p className="mention">{pv.mentionArt42}</p>
      <p className="small muted" style={{ fontFamily: 'var(--sans)', marginTop: 8 }}>Projet généré le {pv.genereLe}.</p>
    </article>
  );
}

const nomFichier = (ag: AssembleeGenerale) => `PV-AG-${ag.date}-projet.pdf`;

/** Chargement différé du module PDF (allège le démarrage ; mis en cache hors-ligne). */
async function exporterPV(pv: PVDocument, fichier: string) {
  const m = await import('../app/pdf');
  m.exporterPV(pv, fichier);
}

export function EcranPV({ etat }: { etat: Etat }) {
  const ag = etat.ag!;
  const pv = genererPV(etat.copro, ag, new Date().toISOString());
  const ouverts = ag.resolutions.filter((r) => !dernierScrutin(r).cloture);
  return (
    <>
      <TopBar titre="Procès-verbal" retour="/ag" />
      <main className="page">
        <div className="no-print"><Etapes actuelle={3} etat={etat} /></div>
        {ouverts.length ? (
          <div className="no-print"><Alerte c={{ niveau: 'avertissement', message: `Votes non clos : résolution${ouverts.length > 1 ? 's' : ''} ${ouverts.map((r) => r.numero).join(', ')}. Elles figurent « non votées » dans le projet.`, article: 'Art. 17 décret 1967' }} /></div>
        ) : null}
        <div className="row no-print">
          <button className="btn primary grow" onClick={() => { void exporterPV(pv, nomFichier(ag)).then(() => actions.marquerPV()); }}>Exporter en PDF</button>
          <button className="btn" onClick={() => window.print()}>Imprimer</button>
        </div>
        <DocumentPV pv={pv} />
        <section className="card no-print">
          <span className="label">Clôture de l’assemblée</span>
          <p className="small muted">Une fois clôturée, l’AG passe dans l’historique et n’est plus modifiable. Le PV reste exportable.</p>
          <button className="btn block" disabled={ouverts.length > 0} onClick={() => {
            if (confirm('Clôturer définitivement cette assemblée générale ?') && actions.cloturerAG()) aller('/');
          }}>Clôturer l’AG</button>
        </section>
      </main>
    </>
  );
}

export function EcranHistorique({ etat, index }: { etat: Etat; index: number }) {
  const h = etat.historique[index];
  if (!h) return <><TopBar titre="Historique" retour="/" /><main className="page"><div className="empty">AG introuvable.</div></main></>;
  const pv = genererPV(h.copro as Copropriete, h.ag, h.clotureeLe);
  return (
    <>
      <TopBar titre="AG clôturée" retour="/" />
      <main className="page">
        <div className="row no-print">
          <button className="btn primary grow" onClick={() => void exporterPV(pv, nomFichier(h.ag))}>Exporter en PDF</button>
          <button className="btn" onClick={() => window.print()}>Imprimer</button>
        </div>
        <DocumentPV pv={pv} />
      </main>
    </>
  );
}
