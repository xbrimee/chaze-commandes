import { useEffect, useState } from 'react'
import { lireVente, type Lecture } from './api.ts'
import { jourDeVente, limite, livraison, partsRestantes, prix } from './format.ts'
import type { Vente } from './vente.ts'

const majuscule = (texte: string) => texte.charAt(0).toUpperCase() + texte.slice(1)

export function PageVente() {
  // null tant que la réponse n'est pas arrivée.
  const [lecture, setLecture] = useState<Lecture | null>(null)
  const [essai, setEssai] = useState(0)

  useEffect(() => {
    // Une réponse arrivée après le départ de la page est ignorée.
    let affichee = true
    void lireVente().then((resultat) => {
      if (affichee) setLecture(resultat)
    })
    return () => {
      affichee = false
    }
  }, [essai])

  function reessayer() {
    setLecture(null)
    setEssai((n) => n + 1)
  }

  if (!lecture) {
    return (
      <main aria-busy="true">
        <p role="status">Chargement de la vente…</p>
      </main>
    )
  }
  if (lecture.etat === 'aucune') {
    return (
      <main>
        <h1>Aucune vente en ce moment</h1>
        <p>La prochaine vente sera annoncée ici.</p>
      </main>
    )
  }
  if (lecture.etat === 'erreur') {
    return (
      <main>
        <h1>La vente n’a pas pu être chargée</h1>
        <p>Vérifiez votre connexion, puis réessayez.</p>
        <button type="button" onClick={reessayer}>
          Réessayer
        </button>
      </main>
    )
  }
  return <FicheVente vente={lecture.vente} />
}

function FicheVente({ vente }: { vente: Vente }) {
  const fin = limite(vente.dateLimite)

  return (
    <main>
      <p>Chaze</p>
      <h1>{vente.plat}</h1>
      <p>{majuscule(jourDeVente(vente.dateVente))}</p>
      <p>À emporter uniquement. Retrait gratuit à Maroe.</p>
      <p>{livraison(vente.livraison)}</p>

      <ul>
        {vente.formules.map((formule) => (
          <li key={formule.id}>
            <span>{majuscule(formule.nom)}</span> <span>{prix(formule.prixXpf)}</span>
          </li>
        ))}
      </ul>

      {vente.commandesOuvertes ? (
        <>
          <p>{partsRestantes(vente.partsRestantes)}</p>
          {/* Le formulaire de commande arrive avec la tâche suivante. */}
          <button type="button">Commander</button>
          <p>Commandes jusqu’au {fin}.</p>
        </>
      ) : (
        <p role="status">
          {vente.partsRestantes === 0
            ? 'Toutes les parts sont prises.'
            : `Les commandes sont fermées depuis le ${fin}.`}
        </p>
      )}
    </main>
  )
}
