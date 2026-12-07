import { useApp } from './app/store';
import { Accueil } from './ui/Accueil';
import { EcranAG } from './ui/AG';
import { EcranCopropriete, EcranJournal, EcranParametres } from './ui/Divers';
import { aller, Toasts, TopBar, useRoute } from './ui/kit';
import { EcranPresence } from './ui/Presence';
import { EcranHistorique, EcranPV } from './ui/PV';
import { EcranResultat } from './ui/Resultat';
import { EcranVote } from './ui/Vote';

export function App() {
  const { pret, etat, erreurStockage } = useApp();
  const [ecran, arg] = useRoute();

  if (!pret || !etat) return <div className="app"><main className="page"><p className="muted">Chargement…</p></main></div>;

  const besoinAG = ['ag', 'presence', 'vote', 'resultat', 'pv'].includes(ecran ?? '');
  let contenu;
  if (besoinAG && !etat.ag) {
    contenu = (
      <>
        <TopBar titre="Aucune AG en cours" retour="/" />
        <main className="page"><div className="empty">Aucune assemblée en cours. <button className="linkbtn" onClick={() => aller('/')}>Retour à l’accueil</button></div></main>
      </>
    );
  } else {
    switch (ecran) {
      case 'ag': contenu = <EcranAG etat={etat} />; break;
      case 'presence': contenu = <EcranPresence etat={etat} />; break;
      case 'vote': contenu = <EcranVote key={arg} etat={etat} resId={arg ?? ''} />; break;
      case 'resultat': contenu = <EcranResultat etat={etat} resId={arg ?? ''} />; break;
      case 'pv': contenu = <EcranPV etat={etat} />; break;
      case 'historique': contenu = <EcranHistorique etat={etat} index={Number(arg)} />; break;
      case 'copropriete': contenu = <EcranCopropriete etat={etat} />; break;
      case 'journal': contenu = <EcranJournal />; break;
      case 'parametres': contenu = <EcranParametres etat={etat} />; break;
      default: contenu = <Accueil etat={etat} />;
    }
  }

  return (
    <div className="app">
      {erreurStockage ? <div className="alert erreur" role="alert" style={{ margin: 8 }}><span className="dot" />{erreurStockage}</div> : null}
      {contenu}
      <Toasts />
    </div>
  );
}
