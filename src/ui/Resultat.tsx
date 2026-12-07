import { formatVoix } from '../domain/format';
import { AIDE_MAJORITE, libelleMajorite, numeroScrutin, type Agregat } from '../domain/rules';
import { actions, contexte, resultatDe } from '../app/store';
import type { Etat } from '../app/db';
import { Alerte, aller, TopBar } from './kit';

function Categorie({ titre, a, cl }: { titre: string; a: Agregat; cl: string }) {
  return (
    <div className={`categorie ${cl}`}>
      <div className="row between">
        <span className="label">{titre}</span>
        <span className="mono">{formatVoix(a.voix)} · {a.membres}</span>
      </div>
      {a.bulletins.length === 0 ? <p className="small muted">Aucun</p> : (
        <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
          {a.bulletins.map((b) => (
            <li key={b.coproprietaireId} className="small">
              {b.nom} — <span className="mono">{formatVoix(b.voix)}</span>
              {b.defaillant ? <span className="muted"> ({b.raisonDefaillance})</span> : b.canal === 'mandataire' ? <span className="muted"> (par {b.mandataire})</span> : b.canal === 'correspondance' ? <span className="muted"> (par correspondance)</span> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function EcranResultat({ etat, resId }: { etat: Etat; resId: string }) {
  const c = contexte(etat.copro, etat.ag!);
  const idx = c.ag.resolutions.findIndex((r) => r.id === resId);
  const r = c.ag.resolutions[idx];
  if (!r) return <><TopBar titre="Résultat" retour="/ag" /><main className="page"><div className="empty">Résolution introuvable.</div></main></>;
  const suivante = c.ag.resolutions[idx + 1];
  const dernier = r.scrutins[r.scrutins.length - 1]!;

  return (
    <>
      <TopBar titre={`Résolution ${r.numero}`} retour="/ag" />
      <main className="page">
        <h2 className="titre">{r.intitule}</h2>
        {r.scrutins.map((s) => {
          const res = resultatDe(c, r, s);
          const estDernier = s.id === dernier.id;
          return (
            <section key={s.id} className={`card${estDernier ? ' key' : ''}`}>
              <div className="row between wrap">
                <span className="label">Vote n° {numeroScrutin(r, s)} · {libelleMajorite(s.majorite)}</span>
                <span className="label">{AIDE_MAJORITE[s.majorite].article}</span>
              </div>
              {s.cloture ? (
                <p className={`verdict ${res.adoptee ? 'ok' : 'ko'}`}>{res.adoptee ? 'Adoptée' : 'Rejetée'}</p>
              ) : (
                <p className="verdict" style={{ color: 'var(--ink-2)', fontSize: 30 }}>Vote en cours</p>
              )}
              <p>{res.motif}</p>
              <Categorie titre="Pour" a={res.pour} cl="pour" />
              <Categorie titre="Contre" a={res.contre} cl="contre" />
              <Categorie titre="Abstention" a={res.abstention} cl="abst" />
              <Categorie titre="Défaillants" a={res.defaillants} cl="" />
              {s.cloture ? <p className="small muted">Clos le {new Date(s.cloture.at).toLocaleString('fr-FR')} par {s.cloture.par}.</p> : null}

              {estDernier && s.cloture && res.passerelle ? (
                <div className="card" style={{ background: 'var(--abst-bg)', borderColor: '#e2d2ac' }}>
                  <span className="label" style={{ color: 'var(--abst)' }}>Passerelle · {res.passerelle.article}</span>
                  <p>{res.passerelle.motif}</p>
                  <button className="btn primary block" onClick={() => { actions.secondVote(r.id); aller(`/vote/${r.id}`); }}>
                    Procéder au second vote · {AIDE_MAJORITE[res.passerelle.majoriteSecondVote].article.replace(' loi 1965', '')}
                  </button>
                  <p className="small muted">Le second vote est immédiat. Si l’assemblée y renonce, la résolution reste rejetée.</p>
                </div>
              ) : null}

              {estDernier && s.cloture ? (
                <button className="btn block" onClick={() => {
                  if (confirm('Rouvrir ce vote ? La réouverture est inscrite au journal (date, auteur).')) { actions.rouvrir(r.id, s.id); aller(`/vote/${r.id}`); }
                }}>Rouvrir le vote</button>
              ) : null}
              {estDernier && !s.cloture && s.origine !== 'initial' && Object.keys(s.votes).length === 0 ? (
                <button className="btn danger block" onClick={() => actions.supprimerSecondVote(r.id)}>Annuler le second vote</button>
              ) : null}
              {estDernier && !s.cloture ? <button className="btn primary block" onClick={() => aller(`/vote/${r.id}`)}>Reprendre le vote</button> : null}
            </section>
          );
        })}
        {r.amendeeEnSeance ? <Alerte c={{ niveau: 'avertissement', message: 'Résolution amendée en séance : votes par correspondance assimilés à un vote « contre ».', article: 'Art. 17-1 A loi 1965 (à confirmer)' }} /> : null}
        <div className="row">
          {suivante ? (
            <button className="btn primary grow" onClick={() => aller(`/vote/${suivante.id}`)}>Résolution suivante</button>
          ) : (
            <button className="btn primary grow" onClick={() => aller('/pv')}>Procès-verbal</button>
          )}
          <button className="btn grow" onClick={() => aller('/ag')}>Ordre du jour</button>
        </div>
      </main>
    </>
  );
}
