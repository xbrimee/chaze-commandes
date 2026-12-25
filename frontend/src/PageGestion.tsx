import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { lireSession, seDeconnecter, type Session } from './api.ts'
import { Cadre } from './Cadre.tsx'
import { Connexion } from './Connexion.tsx'
import type { Brouillon } from './NouvelleVente.tsx'
import { Ventes } from './Ventes.tsx'

/** L'espace de Chaze : sans session ouverte, seulement la connexion (R14, D15). */
export function PageGestion() {
  // null tant que la réponse n'est pas arrivée.
  const [session, setSession] = useState<Session | null>(null)
  const [essai, setEssai] = useState(0)
  // Gardée ici : si la session expire, la saisie revient après la connexion.
  const [saisie, setSaisie] = useState<Brouillon | null>(null)
  const titre = useRef<HTMLHeadingElement>(null)
  const aAnnoncer = useRef(false)

  useEffect(() => {
    // Une réponse arrivée après le départ de la page est ignorée.
    let affichee = true
    void lireSession().then((resultat) => {
      if (affichee) setSession(resultat)
    })
    return () => {
      affichee = false
    }
  }, [essai])

  // Au changement d'écran, le titre reçoit le focus : un lecteur d'écran l'annonce.
  useLayoutEffect(() => {
    if (!session || !aAnnoncer.current) return
    aAnnoncer.current = false
    titre.current?.focus()
  }, [session])

  function passerA(suivante: Session | null) {
    aAnnoncer.current = true
    setSession(suivante)
  }

  function reessayer() {
    passerA(null)
    setEssai((n) => n + 1)
  }

  return (
    <Cadre occupe={!session}>
      <meta name="robots" content="noindex" />
      <div className="texte avec-panneau">
        {session ? (
          <h1 ref={titre} tabIndex={-1} className="titre">
            {session === 'erreur' ? 'La gestion n’a pas pu être chargée' : 'Gestion'}
          </h1>
        ) : (
          <p role="status" className="attente">
            Chargement…
          </p>
        )}
        {session === 'erreur' && (
          <>
            <p>Vérifiez votre réseau, puis réessayez.</p>
            <button type="button" className="bouton" onClick={reessayer}>
              Réessayer
            </button>
          </>
        )}
      </div>
      {session === 'ouverte' && (
        <Espace saisie={saisie} modifier={setSaisie} fermee={() => passerA('fermee')} />
      )}
      {session === 'fermee' && <Connexion ouverte={() => passerA('ouverte')} />}
    </Cadre>
  )
}

type ProprietesEspace = {
  saisie: Brouillon | null
  modifier: (saisie: Brouillon | null) => void
  fermee: () => void
}

function Espace({ saisie, modifier, fermee }: ProprietesEspace) {
  const [envoi, setEnvoi] = useState(false)
  const [echec, setEchec] = useState(false)
  const enCours = useRef(false)
  const expiree = useRef(false)
  const quittee = useRef(false)

  /** Une seule fois : une réponse en retard ne referme pas la session ouverte depuis. */
  function quitter() {
    if (quittee.current) return
    quittee.current = true
    fermee()
  }

  /** La réponse d'une déconnexion efface le cookie : une nouvelle connexion attend qu'elle arrive. */
  function expirer() {
    if (enCours.current) expiree.current = true
    else quitter()
  }

  async function deconnecter() {
    if (enCours.current) return
    enCours.current = true
    setEnvoi(true)
    setEchec(false)
    const faite = await seDeconnecter()
    enCours.current = false
    setEnvoi(false)
    if (faite || expiree.current) quitter()
    else setEchec(true)
  }

  return (
    <div className="carte">
      <Ventes saisie={saisie} modifier={modifier} fermee={expirer} />
      <button
        type="button"
        className="montrer"
        aria-disabled={envoi || undefined}
        onClick={() => void deconnecter()}
      >
        {envoi ? 'Déconnexion…' : 'Se déconnecter'}
      </button>
      {echec && (
        <p role="alert" className="alerte">
          La déconnexion n’est peut-être pas passée. Vérifiez votre réseau, puis réessayez.
        </p>
      )}
    </div>
  )
}
