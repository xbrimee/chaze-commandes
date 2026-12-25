import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { lireCommandes, type CommandeDeGestion } from './api.ts'
import { compte, jourDeVente, majuscule, prix, telephone } from './format.ts'
import { NOMS_REMISE } from './panier.ts'
import type { VenteDeGestion } from './vente.ts'

const partsDe = (commandes: CommandeDeGestion[]) =>
  commandes.flatMap(({ lignes }) => lignes).reduce((somme, { quantite }) => somme + quantite, 0)

type ProprietesCommandes = {
  vente: VenteDeGestion
  revenir: () => void
  /** La session a expiré (R14). */
  fermee: () => void
}

/** Les commandes d'une vente, avec ce qu'il faut pour servir chaque client. */
export function Commandes({ vente, revenir, fermee }: ProprietesCommandes) {
  // null tant qu'aucune liste n'est arrivée.
  const [commandes, setCommandes] = useState<CommandeDeGestion[] | null>(null)
  const [echec, setEchec] = useState(false)
  const [lecture, setLecture] = useState(0)
  const titre = useRef<HTMLHeadingElement>(null)

  useLayoutEffect(() => titre.current?.focus(), [])

  useEffect(() => {
    // Une réponse arrivée après une lecture plus récente, ou après le départ, est ignorée.
    let attendue = true
    void lireCommandes(vente.id).then((resultat) => {
      if (!attendue) return
      if (resultat.etat === 'fermee') return fermee()
      setEchec(resultat.etat === 'erreur')
      if (resultat.etat === 'commandes') setCommandes(resultat.commandes)
    })
    return () => {
      attendue = false
    }
  }, [vente.id, lecture])

  // Au retour sur la page, la session a pu être fermée ailleurs (R14), et des commandes arriver.
  useEffect(() => {
    const relire = () => {
      if (document.visibilityState === 'visible') setLecture((n) => n + 1)
    }
    document.addEventListener('visibilitychange', relire)
    return () => document.removeEventListener('visibilitychange', relire)
  }, [])

  function reessayer() {
    // Le bouton va disparaître : le titre garde le focus.
    titre.current?.focus()
    setEchec(false)
    setLecture((n) => n + 1)
  }

  const annulees = commandes?.filter(({ etat }) => etat === 'annulee') ?? []
  const servies = commandes?.filter(({ etat }) => etat !== 'annulee') ?? []
  const aRemettre = servies.filter(({ etat }) => etat !== 'remise').length

  return (
    <>
      <button type="button" className="retour" onClick={revenir}>
        <svg className="trait" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M12 7H2M6 3 2 7l4 4" />
        </svg>
        <span>Les ventes</span>
      </button>
      <h2 ref={titre} tabIndex={-1}>
        {vente.plat}
      </h2>
      <p className="note">{majuscule(jourDeVente(vente.dateVente))}</p>
      {!commandes && !echec && (
        <p role="status" className="note attente">
          Chargement…
        </p>
      )}
      {echec && (
        <>
          <p role="alert" className="note">
            {commandes ? 'Cette liste n’est peut-être plus à jour.' : 'Les commandes n’ont pas pu être chargées.'}{' '}
            Vérifiez votre réseau, puis réessayez.
          </p>
          <button type="button" className="bouton" onClick={reessayer}>
            Réessayer
          </button>
        </>
      )}
      {commandes && servies.length === 0 && <p className="note">Aucune commande pour le moment.</p>}
      {servies.length > 0 && (
        <>
          <p className={echec ? 'note' : undefined}>
            {compte(servies.length, 'commande')}, {compte(partsDe(servies), 'part')}
          </p>
          <p>{aRemettre > 0 ? `${aRemettre} à remettre` : 'Tout est remis.'}</p>
          <ul className="liste">
            {servies.map((commande) => (
              <Servie key={commande.id} commande={commande} />
            ))}
          </ul>
        </>
      )}
      {annulees.length > 0 && (
        <>
          <h3 className="partie">Commandes annulées</h3>
          <ul className="liste">
            {annulees.map((commande) => (
              <li key={commande.id}>
                <h4>{nomDe(commande)}</h4>
                <Parts commande={commande} />
                <Appel numero={commande.telephone} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

const nomDe = ({ nomClient }: CommandeDeGestion) => nomClient ?? 'Coordonnées effacées'

function Servie({ commande }: { commande: CommandeDeGestion }) {
  const { etat, remise, lieuDepose, totalXpf } = commande
  const estRemise = etat === 'remise'
  return (
    <li>
      <h3>
        {nomDe(commande)}{' '}
        <span className={estRemise ? undefined : 'actuel'}>{estRemise ? 'Remise' : 'À remettre'}</span>
      </h3>
      <Parts commande={commande} />
      <p>
        {NOMS_REMISE[remise]}
        {lieuDepose && ` : ${lieuDepose}`}
      </p>
      <p>
        {estRemise ? 'Total' : 'À encaisser'} : {prix(totalXpf)}
      </p>
      <Appel numero={commande.telephone} />
    </li>
  )
}

const Parts = ({ commande }: { commande: CommandeDeGestion }) => (
  <p>{commande.lignes.map(({ quantite, nom }) => `${quantite} ${nom}`).join(', ')}</p>
)

/** Toucher le numéro lance l'appel. Effacé, il n'y a rien à montrer (R15). */
const Appel = ({ numero }: { numero: string | null }) =>
  numero && (
    <p>
      <a className="appel" href={`tel:+689${numero}`}>
        {telephone(numero)}
      </a>
    </p>
  )
