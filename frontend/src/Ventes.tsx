import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { agirSurVente, lireVentes, type ActionVente } from './api.ts'
import { Commandes } from './Commandes.tsx'
import { jourDeVente, limite, majuscule, reste } from './format.ts'
import { NouvelleVente, type Brouillon } from './NouvelleVente.tsx'
import { saisieDepuis } from './saisie-vente.ts'
import type { VenteDeGestion } from './vente.ts'

const ETATS = { preparee: 'Préparée', ouverte: 'Ouverte', fermee: 'Fermée' }

type Geste = 'Ouvrir' | 'Rouvrir' | 'Fermer' | 'Supprimer'

const GESTES: Record<Geste, { action: ActionVente; question: string; faite: string }> = {
  Ouvrir: {
    action: 'ouverture',
    question: 'Ouvrir cette vente ? Les clients pourront commander. Elle ne pourra plus être supprimée.',
    faite: 'La vente est ouverte : les clients peuvent commander.',
  },
  Rouvrir: {
    action: 'ouverture',
    // Elle est peut-être épuisée : on ne promet pas de nouvelles commandes.
    question: 'Rouvrir cette vente ? Les clients la verront de nouveau sur le site.',
    faite: 'La vente est rouverte : les clients la voient de nouveau.',
  },
  Fermer: {
    action: 'fermeture',
    question:
      'Fermer cette vente ? Les clients ne pourront plus commander ni annuler. Leurs commandes sont gardées.',
    faite: 'La vente est fermée. Ses commandes sont gardées.',
  },
  Supprimer: {
    action: 'suppression',
    question: 'Supprimer cette vente ? Il faudra la refaire pour la retrouver.',
    faite: 'La vente est supprimée.',
  },
}

/** Le serveur vérifie de nouveau : ici, on évite seulement de proposer un geste impossible. */
function gestes({ etat, limitePassee }: VenteDeGestion): Geste[] {
  if (etat === 'ouverte') return ['Fermer']
  if (etat === 'fermee') return limitePassee ? [] : ['Rouvrir']
  return limitePassee ? ['Supprimer'] : ['Ouvrir', 'Supprimer']
}

type ProprietesVentes = {
  /** La vente en cours de préparation, ou null pour voir la liste. */
  saisie: Brouillon | null
  modifier: (saisie: Brouillon | null) => void
  /** La session a expiré (R14). */
  fermee: () => void
}

/** Les ventes de Chaze, la plus récente en premier, et la préparation d'une nouvelle. */
export function Ventes({ saisie, modifier, fermee }: ProprietesVentes) {
  // null tant que la réponse n'est pas arrivée.
  const [ventes, setVentes] = useState<VenteDeGestion[] | 'erreur' | null>(null)
  const [essai, setEssai] = useState(0)
  // Une seule question à la fois, pour une seule action à la fois.
  const [question, setQuestion] = useState<{ id: number; geste: Geste } | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [echec, setEchec] = useState(false)
  // La vente dont on regarde les commandes, ou null.
  const [regardee, setRegardee] = useState<VenteDeGestion | null>(null)
  const [annonce, setAnnonce] = useState<{ texte: string; refus: boolean } | null>(null)
  const enCours = useRef(false)
  const titre = useRef<HTMLHeadingElement>(null)
  const phrase = useRef<HTMLParagraphElement>(null)
  const revient = useRef(false)

  useEffect(() => {
    // Une réponse arrivée après le départ de la page est ignorée.
    let affichee = true
    void lireVentes().then((lecture) => {
      if (!affichee) return
      if (lecture.etat === 'fermee') fermee()
      else setVentes(lecture.etat === 'ventes' ? lecture.ventes : 'erreur')
    })
    return () => {
      affichee = false
    }
  }, [essai])

  // Le résultat reçoit le focus : la vente touchée a pu changer de boutons, ou disparaître.
  useLayoutEffect(() => {
    if (annonce) phrase.current?.focus()
  }, [annonce])

  // De retour du formulaire ou des commandes, le titre de la liste reçoit le focus.
  useLayoutEffect(() => {
    if (!saisie && !regardee && revient.current) titre.current?.focus()
    revient.current = false
  }, [saisie, regardee])

  function relire() {
    setVentes(null)
    setEssai((n) => n + 1)
  }

  function reessayer() {
    // Le bouton va disparaître : le titre garde le focus.
    titre.current?.focus()
    relire()
  }

  /** Revient à la liste, relue : une réponse perdue a pu créer une vente, et un client commander. */
  function revenir(texte?: string) {
    revient.current = !texte
    setAnnonce(texte ? { texte, refus: false } : null)
    modifier(null)
    setRegardee(null)
    relire()
  }

  function commencer(derniere: VenteDeGestion | undefined) {
    if (enCours.current) return
    setQuestion(null)
    setEchec(false)
    modifier(saisieDepuis(derniere))
  }

  function regarder(vente: VenteDeGestion) {
    if (enCours.current) return
    setQuestion(null)
    setEchec(false)
    setRegardee(vente)
  }

  function choisir(id: number, geste: Geste | null) {
    if (enCours.current) return
    setQuestion(geste && { id, geste })
    setEchec(false)
    setAnnonce(null)
  }

  async function confirmer(id: number, geste: Geste) {
    if (enCours.current) return
    enCours.current = true
    setEnvoi(true)
    setEchec(false)
    const resultat = await agirSurVente(id, GESTES[geste].action)
    if (resultat.etat === 'fermee') return fermee()
    if (resultat.etat === 'erreur') {
      setEchec(true)
    } else {
      const refusee = resultat.etat === 'refusee'
      // Déjà supprimée : la réponse du premier essai s'est perdue.
      const dejaFaite = refusee && geste === 'Supprimer' && resultat.code === 'VENTE_INCONNUE'
      const refus = refusee && !dejaFaite
      setQuestion(null)
      setAnnonce({ texte: refus ? resultat.message : GESTES[geste].faite, refus })
      // Après un refus, la liste affichée n'est plus à jour : une autre personne a pu agir.
      const lecture = refusee ? await lireVentes() : resultat
      if (lecture.etat === 'fermee') return fermee()
      setVentes(lecture.etat === 'ventes' ? lecture.ventes : 'erreur')
    }
    enCours.current = false
    setEnvoi(false)
  }

  if (saisie) {
    return (
      <NouvelleVente
        saisie={saisie}
        modifier={modifier}
        annuler={() => revenir()}
        preparee={() => revenir('La vente est préparée. Les clients ne la voient pas encore.')}
        fermee={fermee}
      />
    )
  }

  if (regardee) return <Commandes vente={regardee} revenir={() => revenir()} fermee={fermee} />

  return (
    <>
      <h2 ref={titre} tabIndex={-1}>
        Les ventes
      </h2>
      {annonce && (
        <p ref={phrase} tabIndex={-1} className={annonce.refus ? 'alerte' : 'note'}>
          {annonce.texte}
        </p>
      )}
      {ventes === null && (
        <p role="status" className="note attente">
          Chargement…
        </p>
      )}
      {ventes === 'erreur' && (
        <>
          <p role="alert" className="note">
            Les ventes n’ont pas pu être chargées. Vérifiez votre réseau, puis réessayez.
          </p>
          <button type="button" className="bouton" onClick={reessayer}>
            Réessayer
          </button>
        </>
      )}
      {Array.isArray(ventes) && (
        <button
          type="button"
          className="bouton"
          aria-disabled={envoi || undefined}
          onClick={() => commencer(ventes[0])}
        >
          Préparer une vente
        </button>
      )}
      {Array.isArray(ventes) && ventes.length === 0 && <p className="note">Aucune vente pour le moment.</p>}
      {Array.isArray(ventes) && ventes.length > 0 && (
        <ul className="liste">
          {ventes.map((vente) => (
            <LigneVente
              key={vente.id}
              vente={vente}
              geste={question?.id === vente.id ? question.geste : null}
              envoi={envoi}
              echec={echec}
              regarder={() => regarder(vente)}
              choisir={(geste) => choisir(vente.id, geste)}
              confirmer={(geste) => void confirmer(vente.id, geste)}
            />
          ))}
        </ul>
      )}
    </>
  )
}

type ProprietesLigne = {
  vente: VenteDeGestion
  /** Le geste à confirmer pour cette vente, ou null. */
  geste: Geste | null
  envoi: boolean
  echec: boolean
  regarder: () => void
  choisir: (geste: Geste | null) => void
  confirmer: (geste: Geste) => void
}

function LigneVente({ vente, geste, envoi, echec, regarder, choisir, confirmer }: ProprietesLigne) {
  const question = useRef<HTMLParagraphElement>(null)
  const boutons = useRef<Partial<Record<Geste, HTMLButtonElement | null>>>({})
  const quitte = useRef<Geste | null>(null)

  // La question reçoit le focus, pour être lue. Après « Non », il revient au bouton touché.
  useLayoutEffect(() => {
    if (geste) question.current?.focus()
    else if (quitte.current) boutons.current[quitte.current]?.focus()
    quitte.current = null
  }, [geste])

  function refuser() {
    quitte.current = geste
    choisir(null)
  }

  const possibles = gestes(vente)
  // Une vente préparée n'a pas encore de commandes.
  const aCommandes = vente.etat !== 'preparee'
  return (
    <li>
      <h3 id={`vente-${vente.id}`}>
        {vente.plat} <span className={vente.etat === 'ouverte' ? 'actuel' : undefined}>{ETATS[vente.etat]}</span>
      </h3>
      <p>{majuscule(jourDeVente(vente.dateVente))}</p>
      <p>{reste(vente.partsRestantes, vente.partsTotal)}</p>
      <p className="petit">
        {vente.limitePassee ? 'Date limite passée' : 'Date limite'} : {limite(vente.dateLimite)}
      </p>
      {geste && (
        <>
          <p ref={question} tabIndex={-1} className="question">
            {GESTES[geste].question}
          </p>
          <div className="choix">
            <button
              type="button"
              className="bouton"
              aria-disabled={envoi || undefined}
              onClick={() => confirmer(geste)}
            >
              {envoi ? 'Envoi…' : echec ? 'Réessayer' : `Oui, ${geste.toLowerCase()}`}
            </button>
            {/* Dès l'envoi, c'est peut-être déjà fait : on ne propose plus d'y renoncer. */}
            {!envoi && !echec && (
              <button type="button" className="bouton" onClick={refuser}>
                Non
              </button>
            )}
          </div>
          {echec && (
            <p role="alert" className="alerte">
              Ce n’est peut-être pas passé. Vérifiez votre réseau, puis réessayez.
            </p>
          )}
        </>
      )}
      {!geste && (
        <div className="choix">
          {aCommandes && (
            <button
              type="button"
              className="bouton"
              aria-describedby={`vente-${vente.id}`}
              aria-disabled={envoi || undefined}
              onClick={regarder}
            >
              Voir les commandes
            </button>
          )}
          {possibles.map((possible) => (
            <button
              key={possible}
              ref={(bouton) => {
                boutons.current[possible] = bouton
              }}
              type="button"
              className="bouton"
              aria-describedby={`vente-${vente.id}`}
              aria-disabled={envoi || undefined}
              onClick={() => choisir(possible)}
            >
              {possible}
            </button>
          ))}
        </div>
      )}
    </li>
  )
}
