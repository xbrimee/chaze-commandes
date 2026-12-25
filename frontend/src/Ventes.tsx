import { useEffect, useRef, useState } from 'react'
import { lireVentes } from './api.ts'
import { jourDeVente, limite, majuscule, reste } from './format.ts'
import type { VenteDeGestion } from './vente.ts'

const ETATS = { preparee: 'Préparée', ouverte: 'Ouverte', fermee: 'Fermée' }

/** Les ventes de Chaze, la plus récente en premier. `fermee` : la session a expiré (R14). */
export function Ventes({ fermee }: { fermee: () => void }) {
  // null tant que la réponse n'est pas arrivée.
  const [ventes, setVentes] = useState<VenteDeGestion[] | 'erreur' | null>(null)
  const [essai, setEssai] = useState(0)
  const titre = useRef<HTMLHeadingElement>(null)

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

  function reessayer() {
    // Le bouton va disparaître : le titre garde le focus.
    titre.current?.focus()
    setVentes(null)
    setEssai((n) => n + 1)
  }

  return (
    <>
      <h2 ref={titre} tabIndex={-1}>
        Les ventes
      </h2>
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
      {Array.isArray(ventes) && ventes.length === 0 && <p className="note">Aucune vente pour le moment.</p>}
      {Array.isArray(ventes) && ventes.length > 0 && (
        <ul className="ventes">
          {ventes.map((vente) => (
            <LigneVente key={vente.id} vente={vente} />
          ))}
        </ul>
      )}
    </>
  )
}

function LigneVente({ vente }: { vente: VenteDeGestion }) {
  return (
    <li>
      <h3>
        {vente.plat} <span className={vente.etat === 'ouverte' ? 'ouverte' : undefined}>{ETATS[vente.etat]}</span>
      </h3>
      <p>{majuscule(jourDeVente(vente.dateVente))}</p>
      <p>{reste(vente.partsRestantes, vente.partsTotal)}</p>
      <p className="petit">
        {vente.limitePassee ? 'Date limite passée' : 'Date limite'} : {limite(vente.dateLimite)}
      </p>
    </li>
  )
}
