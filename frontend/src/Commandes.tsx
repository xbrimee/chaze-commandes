import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { agirSurCommande, lireCommandes, type ActionCommande, type CommandeDeGestion } from './api.ts'
import { Confirmation } from './Confirmation.tsx'
import { compte, jourDeVente, majuscule, prix, telephone } from './format.ts'
import { NOMS_REMISE, nombreDeParts, resume, type Choix, type Remise } from './panier.ts'
import type { VenteDeGestion } from './vente.ts'

const TRAJETS: Remise[] = ['maroe', 'fare', 'parea']

/** Les parts de toutes ces commandes, par formule. */
function partsDe(commandes: CommandeDeGestion[]) {
  const parts: Choix = {}
  for (const { formuleId, quantite } of commandes.flatMap(({ lignes }) => lignes)) {
    parts[formuleId] = (parts[formuleId] ?? 0) + quantite
  }
  return parts
}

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
  // Un seul geste à la fois : la commande touchée.
  const [touchee, setTouchee] = useState<number | null>(null)
  // Par commande, le geste dont la réponse s'est perdue : il est peut-être passé.
  const [perdus, setPerdus] = useState<Record<number, ActionCommande>>({})
  // La commande que Chaze demande à annuler, avant de confirmer.
  const [aAnnuler, setAAnnuler] = useState<number | null>(null)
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
      // La liste relue montre si les gestes perdus sont passés : les messages n'ont plus de raison d'être.
      setPerdus({})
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

  function demander(id: number | null) {
    if (!enCours.current) setAAnnuler(id)
  }

  async function agir(commande: CommandeDeGestion, action: ActionCommande) {
    if (enCours.current) return
    enCours.current = true
    derniere.current++
    setTouchee(commande.id)
    setPerdus(({ [commande.id]: _repris, ...autres }) => autres)
    setAAnnuler((id) => (id === commande.id ? id : null))
    setRefus(null)
    const resultat = await agirSurCommande(commande.id, action)
    enCours.current = false
    // Une lecture partie pendant le geste ne sait peut-être pas qu'il a eu lieu.
    derniere.current++
    if (resultat.etat === 'fermee') return fermee()
    setTouchee(null)
    if (resultat.etat === 'erreur') return setPerdus((avant) => ({ ...avant, [commande.id]: action }))
    setAAnnuler(null)
    if (resultat.etat === 'commandes') {
      changee.current = commande.id
      setEchec(false)
      setPerdus({})
      setCommandes(resultat.commandes)
    } else {
      // Le client vient d'annuler, ou une autre personne de marquer la commande remise.
      const { message } = resultat
      setRefus(`${nomDe(commande)} : ${message.charAt(0).toLowerCase()}${message.slice(1)}`)
      setLecture((n) => n + 1)
    }
  }

  const annulees = commandes?.filter(({ etat }) => etat === 'annulee') ?? []
  const servies = commandes?.filter(({ etat }) => etat !== 'annulee') ?? []
  const aRemettre = servies.filter(({ etat }) => etat !== 'remise')
  const partsServies = partsDe(servies)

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
            {compte(servies.length, 'commande')}, {compte(nombreDeParts(partsServies), 'part')}
          </p>
          <p>À préparer : {resume(partsServies, vente.formules)}</p>
          {aRemettre.length > 0 && <p>{aRemettre.length} à remettre</p>}
        </>
      )}
      {TRAJETS.map((trajet) => {
        const duTrajet = servies.filter(({ remise }) => remise === trajet)
        if (duTrajet.length === 0) return null
        const restantes = aRemettre.filter(({ remise }) => remise === trajet)
        return (
          <Fragment key={trajet}>
            <h3 className="partie">{NOMS_REMISE[trajet]}</h3>
            <p>
              {restantes.length > 0
                ? `Reste ${compte(restantes.length, 'commande')} : ${resume(partsDe(restantes), vente.formules)}`
                : 'Tout est remis.'}
            </p>
            <ul className="liste">
              {duTrajet.map((commande) => (
                <Servie
                  key={commande.id}
                  commande={commande}
                  envoi={touchee !== null}
                  touchee={touchee === commande.id}
                  perdu={perdus[commande.id]}
                  demandee={aAnnuler === commande.id}
                  demander={(ouvrir) => demander(ouvrir ? commande.id : null)}
                  agir={(action) => void agir(commande, action)}
                />
              ))}
            </ul>
          </Fragment>
        )
      })}
      {annulees.length > 0 && (
        <>
          <h3 className="partie">Commandes annulées</h3>
          <ul className="liste">
            {annulees.map((commande) => (
              <li key={commande.id}>
                <h4 id={`commande-${commande.id}`} tabIndex={-1}>
                  {nomDe(commande)} <span>Annulée</span>
                </h4>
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
  /** Le geste en cours porte sur cette commande. */
  touchee: boolean
  /** Le geste dont la réponse s'est perdue. */
  perdu: ActionCommande | undefined
  /** L'annulation de cette commande attend une confirmation. */
  demandee: boolean
  demander: (ouvrir: boolean) => void
  agir: (action: ActionCommande) => void
}

function Servie({ commande, envoi, touchee, perdu, demandee, demander, agir }: ProprietesServie) {
  const { id, etat, nomClient, lieuDepose, totalXpf } = commande
  const annuler = useRef<HTMLButtonElement>(null)
  const renonce = useRef(false)

  // Après « Non », le focus revient à « Annuler ».
  useLayoutEffect(() => {
    if (!demandee && renonce.current) annuler.current?.focus()
    renonce.current = false
  }, [demandee])

  function refuser() {
    renonce.current = true
    demander(false)
  }

  const estRemise = etat === 'remise'
  return (
    <li>
      <h4 id={`commande-${id}`} tabIndex={-1}>
        {nomDe(commande)}{' '}
        <span className={estRemise ? undefined : 'actuel'}>{estRemise ? 'Remise' : 'À remettre'}</span>
      </h4>
      <Parts commande={commande} />
      {lieuDepose && <p>À déposer : {lieuDepose}</p>}
      <p>
        {estRemise ? 'Total' : 'À encaisser'} : {prix(totalXpf)}
      </p>
      <Appel numero={commande.telephone} />
      {demandee && !estRemise ? (
        <Confirmation
          question={`Annuler ${nomClient ? `la commande de ${nomClient}` : 'cette commande'} ? C’est définitif, et ses parts seront rendues.`}
          oui="Oui, annuler"
          envoi={envoi}
          // Une remise perdue n'est pas une annulation à réessayer.
          echec={perdu === 'annulation'}
          confirmer={() => agir('annulation')}
          refuser={refuser}
        />
      ) : (
        <>
          <div className="choix">
            <button
              type="button"
              className={estRemise ? 'montrer ecarte' : 'bouton'}
              aria-describedby={`commande-${id}`}
              aria-disabled={envoi || undefined}
              onClick={() => agir(estRemise ? 'attente' : 'remise')}
            >
              {touchee ? 'Envoi…' : estRemise ? 'Remettre en attente' : 'Remise'}
            </button>
            {!estRemise && (
              <button
                ref={annuler}
                type="button"
                className="montrer ecarte"
                aria-describedby={`commande-${id}`}
                aria-disabled={envoi || undefined}
                onClick={() => demander(true)}
              >
                Annuler
              </button>
            )}
          </div>
          {perdu && (
            <p role="alert" className="alerte">
              Ce n’est peut-être pas passé. Vérifiez votre réseau, puis réessayez.
            </p>
          )}
        </>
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
