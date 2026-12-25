import { useLayoutEffect, useRef } from 'react'

type ProprietesConfirmation = {
  question: string
  /** Le bouton qui confirme : « Oui, annuler ». */
  oui: string
  envoi: boolean
  /** La réponse s'est perdue : c'est peut-être déjà fait. */
  echec: boolean
  confirmer: () => void
  refuser: () => void
}

/** Dans la gestion, un geste qui ne se défait pas d'un appui demande d'abord. */
export function Confirmation({ question, oui, envoi, echec, confirmer, refuser }: ProprietesConfirmation) {
  const phrase = useRef<HTMLParagraphElement>(null)

  // La question reçoit le focus, pour être lue.
  useLayoutEffect(() => phrase.current?.focus(), [])

  return (
    <>
      <p ref={phrase} tabIndex={-1} className="question">
        {question}
      </p>
      <div className="choix">
        <button type="button" className="bouton" aria-disabled={envoi || undefined} onClick={confirmer}>
          {envoi ? 'Envoi…' : echec ? 'Réessayer' : oui}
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
  )
}
