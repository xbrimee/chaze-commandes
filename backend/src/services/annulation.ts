import type { Base } from '../base/base.ts'
import { lireCommande, marquerAnnulee, verrouillerCommande } from '../depots/commande.ts'
import { rendreParts } from '../depots/vente.ts'
import { CommandeRefusee } from './commande.ts'

/**
 * Annule la commande de ce jeton et rend ses parts, dans une seule transaction
 * (R12). Renvoie la commande telle que son lien la montre, ou null si le jeton
 * est inconnu.
 */
export async function annulerCommande(base: Base, jeton: string, maintenant: Date) {
  return base.transaction(async (connexion) => {
    // Verrouillée : une deuxième annulation au même instant attend, puis la trouve annulée.
    const commande = await verrouillerCommande(connexion, jeton)
    if (!commande) return null
    // Avant la date limite : un renvoi après une coupure retrouve l'annulation (R12).
    if (commande.etat === 'annulee') return lireCommande(connexion, jeton, maintenant)
    if (commande.etat !== 'enregistree') {
      const etat = commande.etat === 'prete' ? 'prête' : 'remise'
      throw new CommandeRefusee(
        'ANNULATION_IMPOSSIBLE',
        `Cette commande est déjà ${etat} : elle ne peut plus être annulée.`,
      )
    }
    // La date limite des commandes vaut pour l'annulation (R19), et la gestion peut fermer avant.
    if (commande.etatVente !== 'ouverte' || maintenant >= commande.dateLimite) {
      throw new CommandeRefusee(
        'ANNULATION_FERMEE',
        'Les commandes sont fermées : celle-ci ne peut plus être annulée.',
      )
    }
    await marquerAnnulee(connexion, commande.id)
    await rendreParts(connexion, commande.venteId, commande.id)
    return lireCommande(connexion, jeton, maintenant)
  })
}
