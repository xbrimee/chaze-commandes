import type { Base, Connexion } from '../base/base.ts'
import {
  changerEtatCommande,
  lireCommande,
  verrouillerCommande,
  type CommandeAAnnuler,
} from '../depots/commande.ts'
import { rendreParts } from '../depots/vente.ts'
import { CommandeRefusee } from './commande.ts'
import { Refus } from './refus.ts'
import { agirSurCommande } from './remise.ts'

type Situation = Pick<CommandeAAnnuler, 'etat' | 'etatVente' | 'dateLimite'>

/** La date limite des commandes vaut pour l'annulation (R19), et la gestion peut fermer avant. */
function estAnnulable({ etat, etatVente, dateLimite }: Situation, maintenant: Date) {
  return etat === 'enregistree' && etatVente === 'ouverte' && maintenant < dateLimite
}

/** La commande telle que son lien la montre, ou null si le jeton est inconnu. */
export async function revoirCommande(connexion: Connexion, jeton: string, maintenant: Date) {
  const lue = await lireCommande(connexion, jeton)
  if (!lue) return null
  const { etatVente, ...commande } = lue
  const { dateLimite } = commande.vente
  const annulable = estAnnulable({ etat: commande.etat, etatVente, dateLimite }, maintenant)
  return { ...commande, annulable }
}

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
    if (commande.etat === 'annulee') return revoirCommande(connexion, jeton, maintenant)
    if (!estAnnulable(commande, maintenant)) throw expliquerRefus(commande)
    await changerEtatCommande(connexion, commande.id, 'annulee')
    await rendreParts(connexion, commande.venteId, commande.id)
    return revoirCommande(connexion, jeton, maintenant)
  })
}

/** Chaze annule pour un client, même après la date limite (D17). Renvoie les commandes à jour. */
export const annulerPourClient = (base: Base, id: number) =>
  agirSurCommande(base, id, async (connexion, { etat, venteId }) => {
    // Déjà annulée, par un renvoi ou par le client : ses parts sont déjà rendues (R12).
    if (etat === 'annulee') return
    if (etat === 'remise') {
      throw new Refus(
        'COMMANDE_REMISE',
        "Cette commande est déjà remise. Remettez-la en attente avant de l'annuler.",
      )
    }
    await changerEtatCommande(connexion, id, 'annulee')
    await rendreParts(connexion, venteId, id)
  })

function expliquerRefus({ etat }: Situation) {
  if (etat === 'enregistree') {
    return new CommandeRefusee(
      'ANNULATION_FERMEE',
      'Les commandes sont fermées : celle-ci ne peut plus être annulée.',
    )
  }
  const avancement = etat === 'prete' ? 'prête' : 'remise'
  return new CommandeRefusee(
    'ANNULATION_IMPOSSIBLE',
    `Cette commande est déjà ${avancement} : elle ne peut plus être annulée.`,
  )
}
