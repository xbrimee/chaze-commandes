import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { lireVente, type Lecture } from './api.ts'
import sauce from './assets/sauce.webp'
import { jourDeVente, limite, livraison, partsRestantes, prix } from './format.ts'
import {
  changer,
  fraisDeLivraison,
  nombreDeParts,
  resume,
  total,
  type Choix,
  type Remise,
} from './panier.ts'
import type { Formule, Vente } from './vente.ts'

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

type Etape = 'plat' | 'ou'

function FicheVente({ vente }: { vente: Vente }) {
  const fin = limite(vente.dateLimite)
  const [etape, setEtape] = useState<Etape>('plat')
  const [choix, setChoix] = useState<Choix>({})
  const [sansPart, setSansPart] = useState(false)
  const [remise, setRemise] = useState<Remise>('maroe')
  const [lieu, setLieu] = useState('')
  const parts = nombreDeParts(choix)
  const titre = useRef<HTMLHeadingElement>(null)
  const aAnnoncer = useRef(false)

  // Après un changement d'étape, le titre reçoit le focus : un lecteur d'écran
  // annonce la nouvelle étape, et le clavier repart du haut.
  useEffect(() => {
    if (!aAnnoncer.current) return
    aAnnoncer.current = false
    titre.current?.focus()
  }, [etape])

  function aller(suivante: Etape) {
    aAnnoncer.current = true
    setEtape(suivante)
  }

  function modifier(formuleId: number, ecart: 1 | -1) {
    setChoix((avant) => changer(avant, formuleId, ecart, vente.partsRestantes))
    setSansPart(false)
  }

  function commander() {
    if (parts === 0) {
      setSansPart(true)
      return
    }
    aller('ou')
  }

  if (etape === 'ou') {
    return (
      <Cadre>
        <div className="texte avec-panneau">
          <h1 key="ou" ref={titre} tabIndex={-1} className="titre">
            Où la récupérer ?
          </h1>
          <p>À Maroe, ou déposée sur votre route vers Fare ou Parea.</p>
        </div>
        <PanneauRemise
          vente={vente}
          choix={choix}
          remise={remise}
          setRemise={setRemise}
          lieu={lieu}
          setLieu={setLieu}
          retour={() => aller('plat')}
        />
      </Cadre>
    )
  }

  return (
    <Cadre>
      <div className="texte avec-panneau">
        <h1 key="plat" ref={titre} tabIndex={-1} className="titre">
          {vente.plat}
        </h1>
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
              <p>
                <span>{majuscule(formule.nom)}</span>
                <span className="petit">{prix(formule.prixXpf)}</span>
              </p>
              {vente.commandesOuvertes && (
                <Compteur
                  formule={formule}
                  parts={choix[formule.id] ?? 0}
                  complet={parts >= vente.partsRestantes}
                  modifier={(ecart) => modifier(formule.id, ecart)}
                />
              )}
            </li>
          ))}
        </ul>

        {vente.commandesOuvertes ? (
          <>
            <button type="button" className="suite" onClick={commander}>
              <span>Commander</span>
              {parts > 0 && (
                <span>{prix(total(choix, vente.formules, 'maroe', vente.livraison))}</span>
              )}
            </button>
            {sansPart && (
              <p role="alert" className="alerte">
                Choisissez au moins une part.
              </p>
            )}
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

const REMISES: { id: Remise; nom: string; detail: string }[] = [
  { id: 'maroe', nom: 'Je viens à Maroe', detail: 'Retrait gratuit.' },
  { id: 'fare', nom: 'Livraison vers Fare', detail: 'Déposée sur votre route.' },
  { id: 'parea', nom: 'Livraison vers Parea', detail: 'Déposée sur votre route.' },
]

type ProprietesRemise = {
  vente: Vente
  choix: Choix
  remise: Remise
  setRemise: (remise: Remise) => void
  lieu: string
  setLieu: (lieu: string) => void
  retour: () => void
}

/** R11 : le retrait à Maroe, ou la livraison et l'endroit où déposer (R13). */
function PanneauRemise({ vente, choix, remise, setRemise, lieu, setLieu, retour }: ProprietesRemise) {
  const [sansLieu, setSansLieu] = useState(false)
  const champ = useRef<HTMLInputElement>(null)
  const livree = remise !== 'maroe'
  const frais = fraisDeLivraison(remise, nombreDeParts(choix), vente.livraison)
  const parts = resume(choix, vente.formules)

  function continuer(evenement: FormEvent) {
    evenement.preventDefault()
    if (livree && !lieu.trim()) {
      setSansLieu(true)
      champ.current?.focus()
      return
    }
    // Les coordonnées et l'envoi arrivent avec la PR suivante (#28).
  }

  return (
    <form className="carte" noValidate onSubmit={continuer}>
      <button type="button" className="retour" aria-label={`Modifier les parts : ${parts}`} onClick={retour}>
        <svg className="trait" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M12 7H2M6 3 2 7l4 4" />
        </svg>
        <span>{parts}</span>
      </button>

      <fieldset>
        <legend className="cache">Retrait ou livraison</legend>
        {REMISES.map(({ id, nom, detail }) => (
          <label key={id} className="option">
            <span>
              <span>{nom}</span>
              <span className="petit">{detail}</span>
            </span>
            <input
              type="radio"
              name="remise"
              value={id}
              checked={remise === id}
              onChange={() => {
                setRemise(id)
                setSansLieu(false)
              }}
            />
          </label>
        ))}
      </fieldset>
      <p className="petit note">{livraison(vente.livraison)}</p>

      {livree && (
        <div className="champ">
          <label htmlFor="lieu">Où la déposer ?</label>
          <input
            id="lieu"
            ref={champ}
            value={lieu}
            maxLength={200}
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="next"
            placeholder="Devant le magasin, la mairie…"
            aria-invalid={sansLieu || undefined}
            aria-describedby={sansLieu ? 'sans-lieu' : undefined}
            onChange={(evenement) => {
              setLieu(evenement.target.value)
              setSansLieu(false)
            }}
          />
          {sansLieu && (
            <p id="sans-lieu" role="alert" className="alerte">
              Précisez où déposer votre commande.
            </p>
          )}
        </div>
      )}

      <button type="submit" className="suite">
        <span>Continuer</span>
        <span>{prix(total(choix, vente.formules, remise, vente.livraison))}</span>
      </button>
      {livree && (
        <p className="petit note">
          {frais > 0 ? `Dont ${prix(frais)} de livraison.` : 'Livraison offerte.'}
        </p>
      )}
    </form>
  )
}

type ProprietesCompteur = {
  formule: Formule
  parts: number
  complet: boolean
  modifier: (ecart: 1 | -1) => void
}

/** − et + pour une formule. « + » est bloqué quand toutes les parts restantes sont choisies (R07). */
function Compteur({ formule, parts, complet, modifier }: ProprietesCompteur) {
  return (
    <div className="compte">
      <button
        type="button"
        aria-label={`Retirer une part ${formule.nom}`}
        disabled={parts === 0}
        onClick={() => modifier(-1)}
      >
        <svg className="trait" viewBox="0 0 13 13" aria-hidden="true">
          <path d="M1 6.5h11" />
        </svg>
      </button>
      <output aria-label={`Parts ${formule.nom}`} aria-live="polite">
        {parts}
      </output>
      <button
        type="button"
        aria-label={`Ajouter une part ${formule.nom}`}
        disabled={complet}
        onClick={() => modifier(1)}
      >
        <svg className="trait" viewBox="0 0 13 13" aria-hidden="true">
          <path d="M1 6.5h11M6.5 1v11" />
        </svg>
      </button>
    </div>
  )
}
