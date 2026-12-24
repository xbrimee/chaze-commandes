import type { Base, Connexion } from '../base/base.ts'
import {
  changerEtat,
  listerVentes,
  supprimerVente,
  verrouillerVentes,
  type VenteVerrouillee,
} from '../depots/vente.ts'
import { Refus } from './refus.ts'

/** Les ventes pour la gestion. L'heure du téléphone peut être fausse : le serveur compare (R04). */
export async function lireVentes(connexion: Connexion, maintenant: Date) {
  const ventes = await listerVentes(connexion)
  return ventes.map((vente) => ({ ...vente, limitePassee: maintenant >= vente.dateLimite }))
}

/** Ouvre une vente aux clients. Une vente fermée se rouvre aussi, avant sa date limite. */
export const ouvrirVente = (base: Base, id: number, maintenant: Date) =>
  agirSur(base, id, maintenant, async (connexion, vente, ventes) => {
    if (vente.etat === 'ouverte') return
    if (maintenant >= vente.dateLimite) {
      throw new Refus('DATE_LIMITE_PASSEE', 'La date limite de cette vente est passée.')
    }
    if (ventes.some(({ etat }) => etat === 'ouverte')) {
      throw new Refus('VENTE_DEJA_OUVERTE', 'Une autre vente est ouverte : fermez-la avant.')
    }
    await changerEtat(connexion, id, 'ouverte')
  })

/** Retire une vente du site. Ses commandes sont gardées. */
export const fermerVente = (base: Base, id: number, maintenant: Date) =>
  agirSur(base, id, maintenant, async (connexion, vente) => {
    if (vente.etat === 'preparee') {
      throw new Refus('VENTE_PAS_OUVERTE', "Cette vente n'a pas encore été ouverte.")
    }
    await changerEtat(connexion, id, 'fermee')
  })

/** Une vente ne redevient jamais « préparée » : celle-ci n'a donc aucune commande. */
export const retirerVente = (base: Base, id: number, maintenant: Date) =>
  agirSur(base, id, maintenant, async (connexion, vente) => {
    if (vente.etat !== 'preparee') {
      throw new Refus(
        'SUPPRESSION_IMPOSSIBLE',
        'Cette vente a déjà été ouverte : elle ne peut plus être supprimée.',
      )
    }
    await supprimerVente(connexion, id)
  })

type Action = (
  connexion: Connexion,
  vente: VenteVerrouillee,
  ventes: VenteVerrouillee[],
) => Promise<void>

/**
 * Les ventes restent verrouillées jusqu'à la fin : de deux ouvertures au même
 * instant, la deuxième voit la première (R05). Renvoie la liste à jour.
 */
async function agirSur(base: Base, id: number, maintenant: Date, action: Action) {
  return base.transaction(async (connexion) => {
    const ventes = await verrouillerVentes(connexion)
    const vente = ventes.find((candidate) => candidate.id === id)
    if (!vente) throw new Refus('VENTE_INCONNUE', "Cette vente n'existe pas, ou plus.")
    await action(connexion, vente, ventes)
    return lireVentes(connexion, maintenant)
  })
}
