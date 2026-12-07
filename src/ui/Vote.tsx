import { useEffect, useState } from 'react';
import { formatVoix } from '../domain/format';
import { AIDE_MAJORITE, bulletins, libelleMajorite, numeroScrutin, peutClore, type Bulletin, type Resultat } from '../domain/rules';
import type { Choix, Resolution, Scrutin } from '../domain/types';
import { actions, contexte, dernierScrutin, resultatDe, type Ctx } from '../app/store';
import type { Etat } from '../app/db';
import { Alerte, aller, Seg, Toggle, TopBar } from './kit';

type Vue = 'liste' | 'registre' | 'appel';
const VUE_KEY = 'registre-ag:vue';
const AUTO_KEY = 'registre-ag:auto';

export const LIB_CHOIX: Record<Choix, string> = { pour: 'Pour', contre: 'Contre', abstention: 'Abstention' };

export function canalLibelle(b: Bulletin): string {
  if (b.defaillant) return `Défaillant · ${b.raisonDefaillance}`;
  if (b.canal === 'mandataire') return `Pouvoir à ${b.mandataire}`;
  if (b.canal === 'correspondance') return b.choixFormulaire && b.choixFormulaire !== b.choix ? `Correspondance · ${LIB_CHOIX[b.choixFormulaire]} → ${b.choix ? LIB_CHOIX[b.choix] : '—'}` : 'Correspondance';
  return 'En séance';
}

export function EcranVote({ etat, resId }: { etat: Etat; resId: string }) {
  const c = contexte(etat.copro, etat.ag!);
  const idx = c.ag.resolutions.findIndex((r) => r.id === resId);
  const r = c.ag.resolutions[idx];
  const [vue, setVueS] = useState<Vue>(() => (localStorage.getItem(VUE_KEY) as Vue) || 'liste');
  const setVue = (v: Vue) => { localStorage.setItem(VUE_KEY, v); setVueS(v); };
  if (!r) return <><TopBar titre="Résolution introuvable" retour="/ag" /><main className="page"><div className="empty">Cette résolution n’existe plus.</div></main></>;
  const s = dernierScrutin(r);
  const bs = bulletins(c.copro, c.ag, c.rep, r, s);
  const res = resultatDe(c, r, s);
  const prev = c.ag.resolutions[idx - 1];
  const next = c.ag.resolutions[idx + 1];
  const aide = AIDE_MAJORITE[s.majorite];
  const clos = !!s.cloture;
  const verrou = clos || c.bloque;
  const aCorrespondance = bs.some((b) => b.canal === 'correspondance' || b.choixFormulaire);

  return (
    <>
      <TopBar
        titre={`Vote n° ${numeroScrutin(r, s)}`}
        retour="/ag"
        droite={
          <>
            <button className="icon-btn" disabled={!prev} onClick={() => prev && aller(`/vote/${prev.id}`)} aria-label="Résolution précédente">‹ Préc.</button>
            <button className="icon-btn" disabled={!next} onClick={() => next && aller(`/vote/${next.id}`)} aria-label="Résolution suivante">Suiv. ›</button>
          </>
        }
      />
      <main className="page with-bar">
        <section className="card">
          <div className="row between wrap">
            <span className="chip blue">{libelleMajorite(s.majorite)}</span>
            <span className="label">{aide.article}</span>
          </div>
          <h2 className="titre">{r.intitule}</h2>
          {s.origine !== 'initial' ? (
            <Alerte c={{ niveau: 'info', message: `Second vote immédiat à la majorité ${aide.libelle.toLowerCase()} après le vote n° ${numeroScrutin(r, r.scrutins[s.rang - 2]!)}.`, article: s.origine === 'passerelle_25_1' ? 'Art. 25-1 loi 1965' : 'Art. 26-1 loi 1965' }} />
          ) : null}
          <details>
            <summary className="small" style={{ minHeight: 32, cursor: 'pointer', color: 'var(--blue-t)' }}>Règle applicable</summary>
            <p className="small muted" style={{ marginTop: 6 }}>{aide.regle}</p>
          </details>
          <Toggle checked={r.amendeeEnSeance} disabled={clos || r.scrutins.length > 1} onChange={(v) => actions.setAmendee(r.id, v)}>
            <span>Amendée substantiellement en séance</span>
            <span className="small muted" style={{ display: 'block' }}>
              {aCorrespondance ? 'Les votes par correspondance sur cette résolution seront assimilés à un vote « contre » (art. 17-1 A, à confirmer).' : 'Sans effet : aucun vote par correspondance sur cette résolution.'}
            </span>
          </Toggle>
        </section>

        {clos ? (
          <Alerte c={{ niveau: 'info', message: `Vote clos le ${new Date(s.cloture!.at).toLocaleString('fr-FR')} par ${s.cloture!.par}.`, article: 'Registre verrouillé' }} />
        ) : null}
        {c.bloque ? <Alerte c={{ niveau: 'erreur', message: 'Erreur bloquante au contrôle des pouvoirs : corrigez la feuille de présence avant de voter.', article: 'Art. 22 loi 1965' }} /> : null}

        <Seg<Vue> label="Vue" valeur={vue} onChange={setVue} options={[{ v: 'liste', l: 'Liste' }, { v: 'registre', l: 'Registre' }, { v: 'appel', l: 'Appel nominal' }]} />

        {vue === 'liste' ? <VueListe bs={bs} r={r} verrou={verrou} /> : null}
        {vue === 'registre' ? <VueRegistre bs={bs} r={r} res={res} verrou={verrou} c={c} /> : null}
        {vue === 'appel' ? <VueAppel bs={bs} r={r} s={s} verrou={verrou} /> : null}
      </main>
      <BarreResultat c={c} r={r} s={s} res={res} />
    </>
  );
}

function BoutonsChoix({ b, r, verrou, grand }: { b: Bulletin; r: Resolution; verrou: boolean; grand?: boolean }) {
  const dis = verrou || b.verrouille;
  const clic = (ch: Choix) => actions.voter(r.id, b.coproprietaireId, b.choix === ch ? null : ch);
  return (
    <div className={`choix3${grand ? ' grand' : ''}`} role="group" aria-label={`Vote de ${b.nom}`}>
      <button className="pour" aria-pressed={b.choix === 'pour'} disabled={dis} onClick={() => clic('pour')}>Pour</button>
      <button className="contre" aria-pressed={b.choix === 'contre'} disabled={dis} onClick={() => clic('contre')}>Contre</button>
      <button className="abst" aria-pressed={b.choix === 'abstention'} disabled={dis} onClick={() => clic('abstention')}>Abstention</button>
    </div>
  );
}

function lotsDe(c: Ctx, id: string) {
  return c.rep.parCopro.get(id)?.lots.map((l) => l.numero).join(', ') ?? '';
}

function VueListe({ bs, r, verrou }: { bs: Bulletin[]; r: Resolution; verrou: boolean }) {
  return (
    <div className="stack">
      {bs.map((b) => (
        <section key={b.coproprietaireId} className="card votant" style={b.defaillant ? { opacity: 0.75 } : undefined}>
          <div className="entete">
            <div className="grow">
              <div className="nom">{b.nom}</div>
              <div className="small muted">{canalLibelle(b)}</div>
            </div>
            <span className="mono">{formatVoix(b.voix)}</span>
          </div>
          {b.defaillant ? null : <BoutonsChoix b={b} r={r} verrou={verrou} />}
        </section>
      ))}
    </div>
  );
}

function VueRegistre({ bs, r, res, verrou, c }: { bs: Bulletin[]; r: Resolution; res: Resultat; verrou: boolean; c: Ctx }) {
  const cases: { ch: Choix; cl: string; l: string }[] = [
    { ch: 'pour', cl: 'pour', l: 'Pour' },
    { ch: 'contre', cl: 'contre', l: 'Contre' },
    { ch: 'abstention', cl: 'abst', l: 'Abst.' },
  ];
  return (
    <div className="card flat">
      <table className="registre">
        <caption className="visually-hidden">Tableau de scrutin, résolution {r.numero}</caption>
        <thead>
          <tr>
            <th scope="col">Lot</th>
            <th scope="col" style={{ textAlign: 'left' }}>Votant</th>
            <th scope="col">Voix</th>
            {cases.map((x) => <th key={x.ch} scope="col">{x.l}</th>)}
          </tr>
        </thead>
        <tbody>
          {bs.map((b) => (
            <tr key={b.coproprietaireId} className={b.defaillant ? 'def' : undefined}>
              <td className="voix">{lotsDe(c, b.coproprietaireId)}</td>
              <td className="nom">{b.nom}<br /><span className="small muted" style={{ fontWeight: 400 }}>{b.defaillant ? 'Défaillant' : b.canal === 'mandataire' ? 'Pouvoir' : b.canal === 'correspondance' ? 'Corresp.' : 'Séance'}</span></td>
              <td className="voix">{formatVoix(b.voix)}</td>
              {cases.map((x) => {
                const on = b.choix === x.ch;
                return (
                  <td key={x.ch} className={`case ${x.cl}${on ? ' on' : ''}`}>
                    <button disabled={verrou || b.verrouille} aria-pressed={on} aria-label={`${b.nom} : ${x.l}`}
                      onClick={() => actions.voter(r.id, b.coproprietaireId, on ? null : x.ch)}>
                      {on ? '✕' : ''}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="total">
            <td colSpan={2} style={{ textAlign: 'left', padding: '0 8px' }}>TOTAL</td>
            <td className="voix">{formatVoix(res.totalSeuils)}</td>
            <td>{formatVoix(res.pour.voix)}</td>
            <td>{formatVoix(res.contre.voix)}</td>
            <td>{formatVoix(res.abstention.voix)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function VueAppel({ bs, r, s, verrou }: { bs: Bulletin[]; r: Resolution; s: Scrutin; verrou: boolean }) {
  const votants = bs.filter((b) => !b.defaillant);
  const [i, setI] = useState(() => Math.max(0, votants.findIndex((b) => !b.choix)));
  const [auto, setAutoS] = useState(() => localStorage.getItem(AUTO_KEY) !== 'non');
  const setAuto = (v: boolean) => { localStorage.setItem(AUTO_KEY, v ? 'oui' : 'non'); setAutoS(v); };
  useEffect(() => setI(Math.max(0, votants.findIndex((b) => !b.choix))), [s.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const b = votants[Math.min(i, votants.length - 1)];
  if (!b) return <div className="empty">Aucun votant non défaillant pour ce vote.</div>;
  const clic = (ch: Choix) => {
    actions.voter(r.id, b.coproprietaireId, ch);
    if (auto && i < votants.length - 1) setTimeout(() => setI(i + 1), 250);
  };
  return (
    <section className="card key" aria-live="polite">
      <div className="row between">
        <span className="label">Votant {Math.min(i, votants.length - 1) + 1} / {votants.length}</span>
        <span className="mono">{formatVoix(b.voix)} voix</span>
      </div>
      <h2 className="titre">{b.nom}</h2>
      <p className="small muted">{canalLibelle(b)}</p>
      <div className={`choix3 grand`} role="group" aria-label={`Vote de ${b.nom}`}>
        {(['pour', 'contre', 'abstention'] as const).map((ch) => (
          <button key={ch} className={ch === 'abstention' ? 'abst' : ch} aria-pressed={b.choix === ch} disabled={verrou || b.verrouille} onClick={() => clic(ch)}>
            {LIB_CHOIX[ch]}
          </button>
        ))}
      </div>
      <div className="row">
        <button className="btn grow" disabled={i === 0} onClick={() => setI(i - 1)}>‹ Précédent</button>
        <button className="btn grow" disabled={i >= votants.length - 1} onClick={() => setI(i + 1)}>Suivant ›</button>
      </div>
      <Toggle checked={auto} onChange={setAuto}>Passer automatiquement au votant suivant</Toggle>
    </section>
  );
}

function BarreResultat({ c, r, s, res }: { c: Ctx; r: Resolution; s: Scrutin; res: Resultat }) {
  const T = res.totalSeuils || 1;
  const pct = (v: number) => `${Math.min(100, (v / T) * 100)}%`;
  const pc = peutClore(res, c.controles);
  const clos = !!s.cloture;
  const etat = !res.complet
    ? `${res.enAttente.length} vote${res.enAttente.length > 1 ? 's' : ''} à recueillir`
    : `En l’état : ${res.adoptee ? 'adoptée' : 'rejetée'}${res.passerelle ? ' · passerelle possible' : ''}`;
  const seuil = s.majorite === 'unanimite' ? T : res.seuilVoix;
  return (
    <div className="resbar" role="region" aria-label="Résultat en direct">
      <div className="inner">
        <div className="stack" style={{ gap: 2 }}>
          <span className="label">Résultat en direct</span>
          <span style={{ color: res.complet ? (res.adoptee ? 'var(--pour)' : 'var(--contre)') : 'var(--ink-2)', fontWeight: 600 }}>{etat}</span>
        </div>
        <div className="jauge" aria-hidden="true">
          <div className="seg-pour" style={{ left: 0, width: pct(res.pour.voix) }} />
          <div className="seg-contre" style={{ left: pct(res.pour.voix), width: pct(res.contre.voix) }} />
          <div className="seg-abst" style={{ left: pct(res.pour.voix + res.contre.voix), width: pct(res.abstention.voix) }} />
          {res.repereTiers ? <div className="repere tiers" style={{ left: pct(res.repereTiers) }}><span>1/3</span></div> : null}
          {seuil && s.majorite !== 'unanimite' ? <div className="repere" style={{ left: pct(seuil) }}><span>{s.majorite === 'art25' ? '> 1/2' : '2/3'}</span></div> : null}
        </div>
        <div className="legende">
          <span><i style={{ background: 'var(--pour)' }} />Pour {formatVoix(res.pour.voix)}</span>
          <span><i style={{ background: 'var(--contre)' }} />Contre {formatVoix(res.contre.voix)}</span>
          <span><i style={{ background: 'var(--abst-bar)' }} />Abst. {formatVoix(res.abstention.voix)}</span>
          {s.majorite === 'art26' || s.majorite === 'unanimite' ? <span>Membres pour {res.pour.membres}/{res.nbMembres}</span> : null}
        </div>
        {clos ? (
          <button className="btn primary block" onClick={() => aller(`/resultat/${r.id}`)}>Voir le résultat</button>
        ) : (
          <button className="btn primary block" disabled={!pc.ok} title={pc.raison ?? undefined}
            onClick={() => { if (actions.clore(r.id)) aller(`/resultat/${r.id}`); }}>
            {pc.ok ? 'Clore le vote' : `Clore le vote · ${pc.raison}`}
          </button>
        )}
      </div>
    </div>
  );
}
