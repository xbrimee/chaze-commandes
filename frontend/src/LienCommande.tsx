import { useState } from 'react'

const COPIE_RATEE = 'La copie n’a pas marché : copiez le lien à la main.'

/** Le lien à garder pour revoir sa commande (D13), et de quoi le copier. */
export function LienCommande({ jeton }: { jeton: string }) {
  const chemin = `/commande/${jeton}`
  const adresse = `${location.origin}${chemin}`
  const [message, setMessage] = useState('')

  async function copier() {
    try {
      // Absent hors HTTPS, ou refusé par le navigateur : le client copie alors à la main.
      if (!navigator.clipboard) throw new Error('Presse-papiers indisponible')
      await navigator.clipboard.writeText(adresse)
      setMessage('Lien copié.')
    } catch {
      setMessage(COPIE_RATEE)
    }
  }

  return (
    <div className="garder">
      <p>Gardez ce lien pour revoir votre commande.</p>
      <a className="adresse" href={chemin}>
        {adresse}
      </a>
      <button type="button" className="bouton" onClick={() => void copier()}>
        Copier le lien
      </button>
      <p role="status" className="note">
        {message}
      </p>
    </div>
  )
}
