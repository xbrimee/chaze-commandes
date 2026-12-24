import { createHmac, randomBytes } from 'node:crypto'
import type { Connexion } from '../base/base.ts'
import {
  ajouterSession,
  supprimerSession,
  supprimerSessionsExpirees,
  trouverSession,
} from '../depots/session.ts'
import { motDePasseCorrect } from './mot-de-passe.ts'

const DUREE_MS = 30 * 24 * 60 * 60 * 1000

/**
 * L'empreinte d'un jeton dépend aussi de celle du mot de passe : quand il
 * change, aucune session ouverte avant n'est retrouvée (D15).
 */
const empreinteJeton = (jeton: string, empreinteMotDePasse: string) =>
  createHmac('sha256', empreinteMotDePasse).update(jeton).digest('hex')

/** Ouvre une session de 30 jours, ou renvoie null si le mot de passe est faux (R14). */
export async function ouvrirSession(
  connexion: Connexion,
  motDePasse: string,
  empreinteMotDePasse: string,
  maintenant: Date,
) {
  if (!motDePasseCorrect(motDePasse, empreinteMotDePasse)) return null
  const jeton = randomBytes(32).toString('base64url')
  const expireLe = new Date(maintenant.getTime() + DUREE_MS)
  await supprimerSessionsExpirees(connexion, maintenant)
  await ajouterSession(connexion, empreinteJeton(jeton, empreinteMotDePasse), expireLe)
  return { jeton, expireLe }
}

export async function sessionValable(
  connexion: Connexion,
  jeton: string,
  empreinteMotDePasse: string,
  maintenant: Date,
) {
  // La gestion n'est pas configurée : inutile de lire la base que les clients utilisent.
  if (!empreinteMotDePasse) return false
  const session = await trouverSession(connexion, empreinteJeton(jeton, empreinteMotDePasse))
  return session !== null && maintenant < session.expireLe
}

/** Ferme la session sur le serveur : même recopié ailleurs, son jeton ne sert plus. */
export async function fermerSession(
  connexion: Connexion,
  jeton: string,
  empreinteMotDePasse: string,
) {
  await supprimerSession(connexion, empreinteJeton(jeton, empreinteMotDePasse))
}
