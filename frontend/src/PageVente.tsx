import { useEffect, useState, type ReactNode } from 'react'
import { lireVente, type Lecture } from './api.ts'
import sauce from './assets/sauce.webp'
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
      <Cadre occupe>
        <div className="texte">
          <p role="status" className="attente">
            Chargement de la vente…
          </p>
        </div>
      </Cadre>
    )
  }
  if (lecture.etat === 'aucune') {
    return (
      <Cadre>
        <div className="texte">
          <h1 className="titre">Aucune vente en ce moment</h1>
          <p>La prochaine vente sera annoncée ici.</p>
        </div>
      </Cadre>
    )
  }
  if (lecture.etat === 'erreur') {
    return (
      <Cadre>
        <div className="texte">
          <h1 className="titre">La vente n’a pas pu être chargée</h1>
          <p>Vérifiez votre connexion, puis réessayez.</p>
          <button type="button" className="bouton" onClick={reessayer}>
            Réessayer
          </button>
        </div>
      </Cadre>
    )
  }
  return <FicheVente vente={lecture.vente} />
}

/** La photo du plat en fond, le logo en haut, et le contenu de la page. */
function Cadre({ children, occupe = false }: { children: ReactNode; occupe?: boolean }) {
  return (
    <div className="cadre">
      <div className="photo" aria-hidden="true" />
      <header className="haut">
        <span className="logo" role="img" aria-label="Chaze" />
        <span className="lieu">Maroe, Huahine</span>
      </header>
      <main className="vue" aria-busy={occupe || undefined}>
        {children}
      </main>
    </div>
  )
}

function FicheVente({ vente }: { vente: Vente }) {
  const fin = limite(vente.dateLimite)

  return (
    <Cadre>
      <div className="texte avec-panneau">
        <h1 className="titre">{vente.plat}</h1>
      </div>

      <section className="carte" aria-labelledby="jour">
        <div className="tete">
          <img src={sauce} alt="" width={76} height={96} />
          <h2 id="jour">{majuscule(jourDeVente(vente.dateVente))}</h2>
          <p className="petit">À emporter uniquement. Retrait gratuit à Maroe.</p>
          <p className="petit">{livraison(vente.livraison)}</p>
        </div>

        <ul className="formules">
          {vente.formules.map((formule) => (
            <li key={formule.id}>
              <span>{majuscule(formule.nom)}</span> <span>{prix(formule.prixXpf)}</span>
            </li>
          ))}
        </ul>

        {vente.commandesOuvertes ? (
          <>
            {/* Le formulaire de commande arrive avec la tâche suivante. */}
            <button type="button" className="suite">
              Commander
            </button>
            <p className="petit note">
              <span>{partsRestantes(vente.partsRestantes)}</span>.{' '}
              <span>Commandes jusqu’au {fin}.</span>
            </p>
          </>
        ) : (
          <p role="status" className="fermee">
            {vente.partsRestantes === 0
              ? 'Toutes les parts sont prises.'
              : `Les commandes sont fermées depuis le ${fin}.`}
          </p>
        )}
      </section>
    </Cadre>
  )
}
