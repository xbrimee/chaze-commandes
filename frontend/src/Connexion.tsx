import { useRef, useState, type FormEvent } from 'react'
import { seConnecter } from './api.ts'

/** Le mot de passe de la gestion, tiré au hasard et tapé une fois par appareil (D15). */
export function Connexion({ ouverte }: { ouverte: () => void }) {
  const [motDePasse, setMotDePasse] = useState('')
  const [visible, setVisible] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [probleme, setProbleme] = useState<{ message: string; refus: boolean } | null>(null)
  // Un second appui arrive parfois avant le nouvel affichage : le ref le voit tout de suite.
  const enCours = useRef(false)
  const champ = useRef<HTMLInputElement>(null)

  async function connecter(evenement: FormEvent) {
    evenement.preventDefault()
    if (enCours.current) return
    enCours.current = true
    setEnvoi(true)
    setProbleme(null)
    const resultat = await seConnecter(motDePasse)
    enCours.current = false
    setEnvoi(false)
    if (resultat.etat === 'ouverte') return ouverte()
    const coupure = 'La connexion n’a pas abouti. Vérifiez votre réseau, puis réessayez.'
    const message = resultat.etat === 'refusee' ? resultat.message : coupure
    // Sans mot de passe sur le serveur, la saisie n'est pas en cause.
    const refus = resultat.etat === 'refusee' && resultat.code !== 'GESTION_FERMEE'
    setProbleme({ message, refus })
    if (refus) champ.current?.focus()
  }

  return (
    <form className="carte connexion" onSubmit={connecter}>
      {/* Pour que le gestionnaire de mots de passe sache à quoi sert celui-ci. */}
      <input hidden readOnly name="username" autoComplete="username" value="Chaze" />
      <div className="champ">
        <label htmlFor="mot-de-passe">Mot de passe</label>
        <input
          id="mot-de-passe"
          ref={champ}
          type={visible ? 'text' : 'password'}
          autoComplete="current-password"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="go"
          value={motDePasse}
          readOnly={envoi}
          aria-invalid={probleme?.refus || undefined}
          aria-describedby={probleme ? 'probleme' : undefined}
          onChange={(evenement) => {
            setMotDePasse(evenement.target.value)
            setProbleme(null)
          }}
        />
      </div>
      <button type="button" className="montrer" onClick={() => setVisible(!visible)}>
        {visible ? 'Masquer' : 'Afficher'} le mot de passe
      </button>
      <button type="submit" className="suite" aria-disabled={envoi || undefined}>
        {envoi ? 'Connexion…' : 'Se connecter'}
      </button>
      {probleme && (
        <p id="probleme" role="alert" className="alerte">
          {probleme.message}
        </p>
      )}
    </form>
  )
}
