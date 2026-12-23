import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react'
import { envoyerCommande, lireVente, type CommandeEnregistree, type Lecture } from './api.ts'
import sauce from './assets/sauce.webp'
import {
  cleEnvoi,
  NOM_MAX,
  preparerDemande,
  verifierCoordonnees,
  type Cle,
  type Coordonnees,
  type Demande,
  type ErreursCoordonnees,
} from './commande.ts'
import { jourDeVente, limite, livraison, partsRestantes, prix } from './format.ts'
import {
  changer,
  fraisDeLivraison,
  nombreDeParts,
  proposes,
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
  const relecture = useRef(0)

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

  /** Relit la vente sans quitter la page : les choix du client sont gardés. */
  function actualiser() {
    const numero = ++relecture.current
    void lireVente().then((resultat) => {
      // Seule la dernière relecture compte, et seule une vente remplace celle affichée :
      // la fiche reste à l'écran, avec son message, et un envoi en cours garde sa clé (R17).
      if (numero === relecture.current && resultat.etat === 'vente') setLecture(resultat)
    })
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
  return <FicheVente vente={lecture.vente} actualiser={actualiser} />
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

type Etape = 'plat' | 'ou' | 'qui' | 'merci'

// Ces refus portent sur la vente ou les parts : le client y revient pour changer ses choix (R04, R07).
const REFUS_DE_LA_VENTE = new Set(['AUCUNE_VENTE', 'COMMANDES_FERMEES', 'PARTS_INSUFFISANTES', 'FORMULE_INCONNUE'])

function FicheVente({ vente, actualiser }: { vente: Vente; actualiser: () => void }) {
  const fin = limite(vente.dateLimite)
  const [etape, setEtape] = useState<Etape>('plat')
  const [tousLesChoix, setChoix] = useState<Choix>({})
  const choix = proposes(tousLesChoix, vente.formules)
  // Les parts d'une formule disparue sont oubliées : remise plus tard, elle repart de zéro (R07).
  useEffect(() => {
    setChoix((avant) => proposes(avant, vente.formules))
  }, [vente.formules])
  const [alerte, setAlerte] = useState<string | null>(null)
  const [remise, setRemise] = useState<Remise>('maroe')
  const [lieu, setLieu] = useState('')
  const [coordonnees, setCoordonnees] = useState<Coordonnees>({ nom: '', telephone: '' })
  // Gardée d'un écran à l'autre : la même commande renvoyée garde sa clé (R17).
  const cle = useRef<Cle | null>(null)
  // La vente de la commande : une relecture peut remplacer celle affichée (R09).
  const [recu, setRecu] = useState<{ commande: CommandeEnregistree; vente: Vente } | null>(null)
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
    setChoix((avant) => changer(proposes(avant, vente.formules), formuleId, ecart, vente.partsRestantes))
    setAlerte(null)
  }

  function commander() {
    if (parts === 0) {
      setAlerte('Choisissez au moins une part.')
      return
    }
    // Le stock a pu baisser depuis le choix, après un refus du serveur.
    if (parts > vente.partsRestantes) {
      setAlerte(`${partsRestantes(vente.partsRestantes)} : retirez des parts pour continuer.`)
      return
    }
    aller('ou')
  }

  if (etape === 'merci' && recu) {
    const { commande, vente } = recu
    const servies = Object.fromEntries(commande.lignes.map(({ formuleId, quantite }) => [formuleId, quantite]))
    const prenom = coordonnees.nom.trim().split(/\s+/)[0]
    return (
      <Cadre>
        <div className="texte avec-panneau">
          <h1 key="merci" ref={titre} tabIndex={-1} className="titre">
            Merci, {prenom}.
          </h1>
          <p>Votre commande est enregistrée.</p>
        </div>
        <section className="carte" aria-labelledby="recu">
          <h2 id="recu">{majuscule(jourDeVente(vente.dateVente))}</h2>
          <ul className="recu" role="list">
            <li>{resume(servies, vente.formules)}</li>
            <li>{remise === 'maroe' ? NOMS_REMISE.maroe : `${NOMS_REMISE[remise]} : ${lieu.trim()}`}</li>
          </ul>
          <p className="total">
            <span>Total</span>
            <span>{prix(commande.totalXpf)}</span>
          </p>
        </section>
      </Cadre>
    )
  }

  if (etape === 'qui') {
    return (
      <Cadre>
        <div className="texte avec-panneau">
          <h1 key="qui" ref={titre} tabIndex={-1} className="titre">
            Vos coordonnées
          </h1>
          <p>Pour vous joindre au sujet de votre commande.</p>
        </div>
        <PanneauCoordonnees
          vente={vente}
          choix={choix}
          remise={remise}
          lieu={lieu}
          coordonnees={coordonnees}
          setCoordonnees={setCoordonnees}
          cle={cle}
          retour={() => aller('ou')}
          refusee={(message) => {
            setAlerte(message)
            aller('plat')
            actualiser()
          }}
          enregistree={(commande, venteEnvoyee) => {
            setRecu({ commande, vente: venteEnvoyee })
            aller('merci')
          }}
        />
      </Cadre>
    )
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
          suite={() => aller('qui')}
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

        <ul className="formules" role="list">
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
            {alerte && (
              <p role="alert" className="alerte">
                {alerte}
              </p>
            )}
            <p className="petit note">
              <span role="status">{partsRestantes(vente.partsRestantes)}</span>.{' '}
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
  suite: () => void
}

/** R11 : le retrait à Maroe, ou la livraison et l'endroit où déposer (R13). */
function PanneauRemise({ vente, choix, remise, setRemise, lieu, setLieu, retour, suite }: ProprietesRemise) {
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
    suite()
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

const NOMS_REMISE: Record<Remise, string> = {
  maroe: 'Retrait à Maroe',
  fare: 'Livraison vers Fare',
  parea: 'Livraison vers Parea',
}

const ENVOI_PERDU =
  'La commande n’est peut-être pas partie. Vérifiez votre connexion, puis renvoyez-la : elle ne sera pas comptée deux fois.'

type ProprietesCoordonnees = {
  vente: Vente
  choix: Choix
  remise: Remise
  lieu: string
  coordonnees: Coordonnees
  setCoordonnees: (coordonnees: Coordonnees) => void
  cle: RefObject<Cle | null>
  retour: () => void
  /** Un refus sur la vente ou les parts, montré à l'écran des parts. */
  refusee: (message: string) => void
  enregistree: (commande: CommandeEnregistree, vente: Vente) => void
}

/** R13 : le nom et le téléphone, puis l'envoi de la commande (R17). */
function PanneauCoordonnees(proprietes: ProprietesCoordonnees) {
  const { vente, choix, remise, lieu, coordonnees, setCoordonnees, cle, retour, refusee, enregistree } = proprietes
  const [erreurs, setErreurs] = useState<ErreursCoordonnees>({})
  const [probleme, setProbleme] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  // La réponse s'est perdue : la commande a peut-être été enregistrée. Modifiée, elle
  // recevrait une nouvelle clé et pourrait compter deux fois : elle reste figée (R17).
  const [incertain, setIncertain] = useState(false)
  const fige = envoi || incertain
  // Un second appui arrive parfois avant le nouvel affichage : le ref le voit tout de suite.
  const enCours = useRef(false)
  const envoyee = useRef<{ demande: Omit<Demande, 'cleEnvoi'>; vente: Vente } | null>(null)
  const champs = { nom: useRef<HTMLInputElement>(null), telephone: useRef<HTMLInputElement>(null) }

  function changer(champ: keyof Coordonnees, valeur: string) {
    setCoordonnees({ ...coordonnees, [champ]: valeur })
    setErreurs((avant) => ({ ...avant, [champ]: undefined }))
    setProbleme(null)
  }

  async function commander(evenement: FormEvent) {
    evenement.preventDefault()
    if (enCours.current) return
    const trouvees = verifierCoordonnees(coordonnees)
    setErreurs(trouvees)
    setProbleme(null)
    const aCorriger = trouvees.nom ? 'nom' : trouvees.telephone ? 'telephone' : null
    if (aCorriger) {
      champs[aCorriger].current?.focus()
      return
    }

    // Après un envoi incertain, la même demande repart telle quelle, même si une relecture
    // a changé la vente entre-temps : changée, elle aurait une autre clé (R17).
    const tentative =
      incertain && envoyee.current
        ? envoyee.current
        : { demande: preparerDemande(choix, remise, lieu, coordonnees), vente }
    envoyee.current = tentative
    cle.current = cleEnvoi(cle.current, JSON.stringify(tentative.demande))
    enCours.current = true
    setEnvoi(true)
    const resultat = await envoyerCommande({ cleEnvoi: cle.current.cle, ...tentative.demande })
    enCours.current = false
    setEnvoi(false)
    if (resultat.etat === 'enregistree') {
      enregistree(resultat.commande, tentative.vente)
      return
    }
    if (resultat.etat === 'refusee' && REFUS_DE_LA_VENTE.has(resultat.code)) {
      refusee(resultat.message)
      return
    }
    // Un refus n'a rien enregistré : la commande redevient modifiable.
    setIncertain(resultat.etat === 'erreur')
    setProbleme(resultat.etat === 'refusee' ? resultat.message : ENVOI_PERDU)
  }

  const champ = (id: keyof Coordonnees, libelle: string, reglages: object) => (
    <div className="champ">
      <label htmlFor={id}>{libelle}</label>
      <input
        id={id}
        ref={champs[id]}
        value={coordonnees[id]}
        readOnly={fige}
        aria-invalid={erreurs[id] ? true : undefined}
        aria-describedby={erreurs[id] ? `erreur-${id}` : undefined}
        onChange={(evenement) => changer(id, evenement.target.value)}
        {...reglages}
      />
      {erreurs[id] && (
        <p id={`erreur-${id}`} className="alerte">
          {erreurs[id]}
        </p>
      )}
    </div>
  )

  return (
    <form className="carte" noValidate onSubmit={commander}>
      <button
        type="button"
        className="retour"
        aria-label={`Modifier le retrait : ${NOMS_REMISE[remise]}`}
        disabled={fige}
        onClick={retour}
      >
        <svg className="trait" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M12 7H2M6 3 2 7l4 4" />
        </svg>
        <span>{NOMS_REMISE[remise]}</span>
      </button>

      {champ('nom', 'Nom', {
        maxLength: NOM_MAX,
        autoComplete: 'name',
        autoCapitalize: 'words',
        enterKeyHint: 'next',
      })}
      {champ('telephone', 'Téléphone', {
        type: 'tel',
        autoComplete: 'tel-national',
        enterKeyHint: 'send',
        placeholder: '87 12 34 56',
      })}

      <button type="submit" className="suite" aria-disabled={envoi || undefined}>
        <span>{envoi ? 'Envoi en cours…' : incertain ? 'Renvoyer la commande' : 'Commander'}</span>
        <span>{prix(total(choix, vente.formules, remise, vente.livraison))}</span>
      </button>
      {probleme && (
        <p role="alert" className="alerte">
          {probleme}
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
