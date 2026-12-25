import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { lireCommandes, marquerCommande, type CommandeDeGestion } from './api.ts'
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
  // Un seul geste à la fois : la commande touchée, et si sa réponse s'est perdue.
  const [geste, setGeste] = useState<{ id: number; perdu: boolean } | null>(null)
  const [refus, setRefus] = useState<string | null>(null)
  const enCours = useRef(false)
  // Le numéro de la dernière demande : une réponse plus ancienne est ignorée.
  const derniere = useRef(0)
  const changee = useRef<number | null>(null)
  const titre = useRef<HTMLHeadingElement>(null)
  const phrase = useRef<HTMLParagraphElement>(null)

  useLayoutEffect(() => titre.current?.focus(), [])

  useEffect(() => {
    const numero = ++derniere.current
    void lireCommandes(vente.id).then((resultat) => {
      // Même en retard, ce refus compte : la session est finie (R14).
      if (resultat.etat === 'fermee') return fermee()
      // Pendant un geste, la liste ne bouge pas : son bouton changerait de sens avant la réponse.
      if (numero !== derniere.current || enCours.current) return
      setEchec(resultat.etat === 'erreur')
      if (resultat.etat !== 'commandes') return
      setCommandes(resultat.commandes)
      // La liste relue montre si le geste est passé : le message n'a plus de raison d'être.
      setGeste((avant) => (avant?.perdu ? null : avant))
    })
    return () => {
      derniere.current++
    }
  }, [vente.id, lecture])

  // Après un geste, le nom du client reçoit le focus, avec son nouvel état. Pas le bouton
  // qui apparaît : un appui de trop déferait le geste.
  useLayoutEffect(() => {
    if (changee.current) document.getElementById(`commande-${changee.current}`)?.focus()
    changee.current = null
  }, [commandes])

  useLayoutEffect(() => {
    if (refus) phrase.current?.focus()
  }, [refus])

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

  async function marquer(commande: CommandeDeGestion) {
    if (enCours.current) return
    enCours.current = true
    derniere.current++
    setGeste({ id: commande.id, perdu: false })
    setRefus(null)
    const resultat = await marquerCommande(commande.id, commande.etat === 'remise' ? 'attente' : 'remise')
    enCours.current = false
    // Une lecture partie pendant le geste ne sait peut-être pas qu'il a eu lieu.
    derniere.current++
    if (resultat.etat === 'fermee') return fermee()
    if (resultat.etat === 'erreur') return setGeste({ id: commande.id, perdu: true })
    setGeste(null)
    if (resultat.etat === 'commandes') {
      changee.current = commande.id
      setEchec(false)
      setCommandes(resultat.commandes)
    } else {
      // Le client vient d'annuler : la liste affichée n'est plus à jour.
      const { message } = resultat
      setRefus(`${nomDe(commande)} : ${message.charAt(0).toLowerCase()}${message.slice(1)}`)
      setLecture((n) => n + 1)
    }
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
      {refus && (
        <p ref={phrase} tabIndex={-1} className="alerte">
          {refus}
        </p>
      )}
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
          <p className={echec || refus ? 'note' : undefined}>
            {compte(servies.length, 'commande')}, {compte(partsDe(servies), 'part')}
          </p>
          <p>{aRemettre > 0 ? `${aRemettre} à remettre` : 'Tout est remis.'}</p>
          <ul className="liste">
            {servies.map((commande) => (
              <Servie
                key={commande.id}
                commande={commande}
                envoi={geste !== null && !geste.perdu}
                touchee={geste?.id === commande.id}
                marquer={() => void marquer(commande)}
              />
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

type ProprietesServie = {
  commande: CommandeDeGestion
  /** Un geste est en cours, sur cette commande ou sur une autre. */
  envoi: boolean
  /** Le dernier geste porte sur cette commande : il est en cours, ou sa réponse s'est perdue. */
  touchee: boolean
  marquer: () => void
}

function Servie({ commande, envoi, touchee, marquer }: ProprietesServie) {
  const { id, etat, remise, lieuDepose, totalXpf } = commande
  const estRemise = etat === 'remise'
  const libelle = estRemise ? 'Remettre en attente' : 'Remise'
  return (
    <li>
      <h3 id={`commande-${id}`} tabIndex={-1}>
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
      <button
        type="button"
        className={estRemise ? 'montrer corriger' : 'bouton'}
        aria-describedby={`commande-${id}`}
        aria-disabled={envoi || undefined}
        onClick={marquer}
      >
        {envoi && touchee ? 'Envoi…' : libelle}
      </button>
      {!envoi && touchee && (
        <p role="alert" className="alerte">
          Ce n’est peut-être pas passé. Vérifiez votre réseau, puis réessayez.
        </p>
      )}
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
