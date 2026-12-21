import type { Vente } from './vente.ts'

export type Lecture = { etat: 'vente'; vente: Vente } | { etat: 'aucune' } | { etat: 'erreur' }

/** Lit la vente ouverte. Un 404 veut dire qu'il n'y en a pas : tout autre échec est une erreur. */
export async function lireVente(): Promise<Lecture> {
  try {
    const reponse = await fetch('/api/vente')
    if (reponse.status === 404) return { etat: 'aucune' }
    if (!reponse.ok) return { etat: 'erreur' }
    return { etat: 'vente', vente: (await reponse.json()) as Vente }
  } catch {
    // Pas de réseau, ou une réponse qui n'est pas du JSON.
    return { etat: 'erreur' }
  }
}
