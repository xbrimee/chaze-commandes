import { useEffect, useRef, useState } from 'react'
import { annulerCommande, type CommandeVue } from './api.ts'
import { TELEPHONE_CHAZE } from './chaze.ts'
import { limite } from './format.ts'

type ProprietesAnnulation = {
  commande: CommandeVue
  annulee: (commande: CommandeVue) => void
  /** Après un refus, la commande affichée n'est plus à jour. */
  relire: () => void
}

/** Le client annule sa commande lui-même, tant que le serveur la dit annulable (R19). */
export function Annulation({ commande, annulee, relire }: ProprietesAnnulation) {
  const [ouverte, setOuverte] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [echec, setEchec] = useState(false)
  const [refus, setRefus] = useState<string | null>(null)
  const enCours = useRef(false)
  const bouton = useRef<HTMLButtonElement>(null)
  const phrase = useRef<HTMLParagraphElement>(null)
  const aAnnoncer = useRef(false)

  // La question ou le refus reçoit le focus, pour être lu. Après « Non », il revient au bouton.
  useEffect(() => {
    if (!aAnnoncer.current) return
    aAnnoncer.current = false
    ;(phrase.current ?? bouton.current)?.focus()
  }, [ouverte, refus])

  function demander(ouvrir: boolean) {
    if (enCours.current) return
    aAnnoncer.current = true
    setOuverte(ouvrir)
  }

  async function annuler() {
    if (enCours.current) return
    enCours.current = true
    setEnvoi(true)
    setEchec(false)
    const resultat = await annulerCommande(commande.jeton)
    enCours.current = false
    setEnvoi(false)
    if (resultat.etat === 'annulee') {
      annulee(resultat.commande)
    } else if (resultat.etat === 'refusee') {
      aAnnoncer.current = true
      setRefus(resultat.message)
      relire()
    } else {
      setEchec(true)
    }
  }

  if (refus) {
    return (
      <div className="annulation">
        <p ref={phrase} tabIndex={-1}>
          {refus}
        </p>
        <p className="petit note">
          Une question ? Appelez Chaze au <a href={TELEPHONE_CHAZE.lien}>{TELEPHONE_CHAZE.texte}</a>.
        </p>
      </div>
    )
  }
  if (!commande.annulable) return null

  if (!ouverte) {
    return (
      <div className="annulation">
        <button ref={bouton} type="button" className="bouton" onClick={() => demander(true)}>
          Annuler ma commande
        </button>
        <p className="petit note">Possible jusqu’au {limite(commande.vente.dateLimite)}.</p>
      </div>
    )
  }
  return (
    <div className="annulation">
      <p ref={phrase} tabIndex={-1}>
        Annuler cette commande ? Vos parts seront rendues.
      </p>
      <div className="choix">
        <button type="button" className="bouton" aria-disabled={envoi} onClick={() => void annuler()}>
          {envoi ? 'Annulation…' : echec ? 'Réessayer' : 'Oui, annuler'}
        </button>
        {/* Après une coupure, la commande est peut-être déjà annulée : on ne propose plus de la garder. */}
        {!echec && (
          <button
            type="button"
            className="bouton"
            aria-disabled={envoi}
            onClick={() => demander(false)}
          >
            Non, la garder
          </button>
        )}
      </div>
      {echec && (
        <p role="alert" className="alerte">
          L’annulation n’est peut-être pas passée. Vérifiez votre connexion, puis réessayez.
        </p>
      )}
    </div>
  )
}
