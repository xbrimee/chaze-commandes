import type { Base } from '../base/base.ts'
import { trouverVenteOuverte, type VenteOuverte } from '../depots/vente.ts'

/** R04 : les commandes ferment à la date limite, ou quand il ne reste plus de part. */
export function commandesOuvertes(
  vente: Pick<VenteOuverte, 'dateLimite' | 'partsRestantes'>,
  maintenant: Date,
) {
  return maintenant < vente.dateLimite && vente.partsRestantes > 0
}

export async function lireVenteEnCours(base: Base, maintenant: Date) {
  const ouverte = await trouverVenteOuverte(base)
  if (!ouverte) return null

  const { id: _id, ...vente } = ouverte
  return { ...vente, commandesOuvertes: commandesOuvertes(vente, maintenant) }
}
