import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { creerVente } from './api.ts'
import { cleEnvoi, type Cle } from './commande.ts'
import { preparerVente, type Saisie } from './saisie-vente.ts'

const FORMULES_MAX = 10

/** La saisie, et la clé de son dernier envoi : renvoyée, la même vente n'est préparée qu'une fois (R17). */
export type Brouillon = Saisie & { cle?: Cle }

type ProprietesNouvelleVente = {
  saisie: Brouillon
  modifier: (saisie: Brouillon) => void
  annuler: () => void
  preparee: () => void
  /** La session a expiré : la saisie est gardée par la page, pour après la connexion (R14). */
  fermee: () => void
}

/** Chaze prépare une vente. Le serveur vérifie tout, et la page montre ses messages sous les champs. */
export function NouvelleVente({ saisie, modifier, annuler, preparee, fermee }: ProprietesNouvelleVente) {
  const [erreurs, setErreurs] = useState<Record<string, string>>({})
  const [probleme, setProbleme] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const aCorriger = useRef(false)
  const enCours = useRef(false)
  const affichee = useRef(false)
  const formulaire = useRef<HTMLFormElement>(null)
  const titre = useRef<HTMLHeadingElement>(null)
  const ajout = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => titre.current?.focus(), [])

  useEffect(() => {
    affichee.current = true
    return () => {
      affichee.current = false
    }
  }, [])

  // Après un refus, le premier champ à corriger reçoit le focus. Pendant la correction, il ne bouge plus.
  useLayoutEffect(() => {
    if (!aCorriger.current) return
    aCorriger.current = false
    formulaire.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()
  }, [erreurs])

  // Une formule ajoutée reçoit le focus. Après un retrait, il va au bouton pour en ajouter.
  const nombre = saisie.formules.length
  const nombreAvant = useRef(nombre)
  useLayoutEffect(() => {
    if (nombre > nombreAvant.current) document.getElementById(`formules.${nombre - 1}.nom`)?.focus()
    if (nombre < nombreAvant.current) ajout.current?.focus()
    nombreAvant.current = nombre
  }, [nombre])

  async function preparer(evenement: FormEvent) {
    evenement.preventDefault()
    if (enCours.current) return
    enCours.current = true
    setEnvoi(true)
    setProbleme(null)
    const demande = preparerVente(saisie)
    const cle = cleEnvoi(saisie.cle ?? null, JSON.stringify(demande))
    modifier({ ...saisie, cle })
    const resultat = await creerVente({ cleEnvoi: cle.cle, ...demande })
    // Après une déconnexion, la réponse ne doit pas refermer un formulaire rouvert depuis.
    if (!affichee.current) return
    enCours.current = false
    setEnvoi(false)
    if (resultat.etat === 'creee') return preparee()
    if (resultat.etat === 'fermee') return fermee()
    if (resultat.etat === 'refusee') {
      aCorriger.current = true
      setErreurs(resultat.champs ?? {})
      setProbleme(resultat.message)
    } else {
      setErreurs({})
      setProbleme(
        'La réponse n’est pas arrivée. Vérifiez votre réseau, puis réessayez : la vente ne sera pas en double.',
      )
    }
  }

  function changer(valeurs: Partial<Saisie>, champ: string) {
    if (enCours.current) return
    const corrigee = { ...saisie, ...valeurs }
    modifier(corrigee)
    setProbleme(null)
    const perimes = [champ, ...champsLies(corrigee, champ)]
    setErreurs((avant) => Object.fromEntries(Object.entries(avant).filter(([autre]) => !perimes.includes(autre))))
  }

  function changerFormule(rang: number, valeurs: Partial<Saisie['formules'][number]>, champ: string) {
    const formules = saisie.formules.map((formule, i) => (i === rang ? { ...formule, ...valeurs } : formule))
    changer({ formules }, `formules.${rang}.${champ}`)
  }

  function changerNombreDeFormules(formules: Saisie['formules']) {
    if (enCours.current) return
    modifier({ ...saisie, formules })
    setProbleme(null)
    // Les rangs ont changé : les messages ne seraient plus sous la bonne formule.
    setErreurs((avant) =>
      Object.fromEntries(Object.entries(avant).filter(([champ]) => !champ.startsWith('formules'))),
    )
  }

  /** Un champ de texte de la saisie. Son chemin est celui du serveur, qui le nomme dans ses messages. */
  const champ = (chemin: string, libelle: string, cle: Exclude<keyof Saisie, 'formules'>, reglages: Reglages = {}) => (
    <Champ
      id={chemin}
      libelle={libelle}
      value={saisie[cle]}
      erreur={erreurs[chemin]}
      readOnly={envoi}
      onChange={(evenement) => changer({ [cle]: evenement.target.value }, chemin)}
      {...reglages}
    />
  )

  return (
    <form ref={formulaire} className="nouvelle" noValidate onSubmit={preparer}>
      <button type="button" className="retour" disabled={envoi} onClick={annuler}>
        <svg className="trait" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M12 7H2M6 3 2 7l4 4" />
        </svg>
        <span>Les ventes</span>
      </button>
      <h2 ref={titre} tabIndex={-1}>
        Préparer une vente
      </h2>
      {champ('plat', 'Plat', 'plat', { maxLength: 100, autoCapitalize: 'sentences' })}
      {champ('dateVente', 'Jour de la vente', 'dateVente', { type: 'date' })}
      <div className="duo">
        {champ('dateLimite', 'Commandes jusqu’au', 'limiteJour', { type: 'date' })}
        <Champ
          id="heureLimite"
          libelle="Heure de Tahiti"
          type="time"
          value={saisie.limiteHeure}
          readOnly={envoi}
          aria-invalid={erreurs.dateLimite ? true : undefined}
          aria-describedby={erreurs.dateLimite ? 'erreur-dateLimite' : undefined}
          onChange={(evenement) => changer({ limiteHeure: evenement.target.value }, 'dateLimite')}
        />
      </div>
      {champ('parts', 'Nombre de parts', 'parts', ENTIER)}

      <fieldset>
        <legend>Formules</legend>
        {saisie.formules.map(({ nom, prix }, rang) => (
          <div key={rang}>
            <div className="duo">
              <Champ
                id={`formules.${rang}.nom`}
                libelle={`Formule ${rang + 1}`}
                value={nom}
                erreur={erreurs[`formules.${rang}.nom`]}
                readOnly={envoi}
                maxLength={100}
                autoCapitalize="none"
                onChange={(evenement) => changerFormule(rang, { nom: evenement.target.value }, 'nom')}
              />
              <Champ
                id={`formules.${rang}.prixXpf`}
                libelle="Prix en francs"
                aria-label={`Prix en francs, formule ${rang + 1}`}
                value={prix}
                erreur={erreurs[`formules.${rang}.prixXpf`]}
                readOnly={envoi}
                onChange={(evenement) => changerFormule(rang, { prix: evenement.target.value }, 'prixXpf')}
                {...ENTIER}
              />
            </div>
            {saisie.formules.length > 1 && (
              <button
                type="button"
                className="montrer"
                aria-label={`Retirer la formule ${rang + 1}`}
                onClick={() => changerNombreDeFormules(saisie.formules.filter((_, i) => i !== rang))}
              >
                Retirer
              </button>
            )}
          </div>
        ))}
        {saisie.formules.length < FORMULES_MAX && (
          <button
            ref={ajout}
            type="button"
            className="bouton"
            onClick={() => changerNombreDeFormules([...saisie.formules, { nom: '', prix: '' }])}
          >
            Ajouter une formule
          </button>
        )}
      </fieldset>

      <fieldset>
        <legend>Livraison</legend>
        <div className="duo egal">
          {champ('livraison.fraisXpf', 'Prix en francs', 'frais', ENTIER)}
          {champ('livraison.offerteDes', 'Offerte dès (parts)', 'offerteDes', { ...ENTIER, consigne: 'consigne-offerte' })}
        </div>
        <p id="consigne-offerte" className="petit note">
          Laissez « Offerte dès » vide si elle ne l’est jamais.
        </p>
      </fieldset>

      <button type="submit" className="suite" aria-disabled={envoi || undefined}>
        {envoi ? 'Envoi…' : 'Préparer la vente'}
      </button>
      {probleme && (
        <p role="alert" className="alerte">
          {probleme}
        </p>
      )}
    </form>
  )
}

/**
 * Les champs remplis dont le message peut dépendre de celui qui change : un nom
 * déjà pris, ou une date limite après la vente. Le serveur les revérifie à l'envoi.
 */
function champsLies({ limiteJour, limiteHeure, formules }: Saisie, champ: string) {
  if (champ === 'dateVente') return limiteJour && limiteHeure ? ['dateLimite'] : []
  if (!champ.endsWith('.nom')) return []
  return formules.flatMap(({ nom }, rang) => (nom.trim() ? [`formules.${rang}.nom`] : []))
}

/** `consigne` : l'identifiant d'un texte d'aide, lu avec le champ. */
type Reglages = InputHTMLAttributes<HTMLInputElement> & { consigne?: string }

const ENTIER: Reglages = { inputMode: 'numeric', autoComplete: 'off', maxLength: 12 }

type ProprietesChamp = Reglages & { id: string; libelle: string; erreur?: string | undefined }

function Champ({ id, libelle, erreur, consigne, ...reglages }: ProprietesChamp) {
  const lusAvec = [erreur && `erreur-${id}`, consigne].filter(Boolean).join(' ')
  return (
    <div className="champ">
      <label htmlFor={id}>{libelle}</label>
      <input
        id={id}
        aria-invalid={erreur ? true : undefined}
        aria-describedby={lusAvec || undefined}
        {...reglages}
      />
      {erreur && (
        <p id={`erreur-${id}`} className="alerte">
          {erreur}
        </p>
      )}
    </div>
  )
}
