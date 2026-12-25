import type { Base, Connexion } from '../base/base.ts'
import { changerEtatCommande, listerCommandes, verrouillerParNumero } from '../depots/commande.ts'
import { venteExiste } from '../depots/vente.ts'
import { Refus } from './refus.ts'

/** Les commandes d'une vente, avec les données des clients : pour la gestion seulement (R14). */
export async function lireCommandes(connexion: Connexion, venteId: number) {
  if (!(await venteExiste(connexion, venteId))) {
    throw new Refus('VENTE_INCONNUE', "Cette vente n'existe pas, ou plus.")
  }
  return listerCommandes(connexion, venteId)
}

/** Le client a son plat. Il ne peut plus annuler (R19). */
export const marquerRemise = (base: Base, id: number) => changer(base, id, 'remise')

/** Corrige un appui par erreur : la commande est de nouveau à remettre. */
export const remettreEnAttente = (base: Base, id: number) => changer(base, id, 'enregistree')

async function changer(base: Base, id: number, etat: 'enregistree' | 'remise') {
  return base.transaction(async (connexion) => {
    // Verrouillée : si le client annule au même instant, un seul des deux passe (R12).
    const commande = await verrouillerParNumero(connexion, id)
    if (!commande) throw new Refus('COMMANDE_INCONNUE', "Cette commande n'existe pas.")
    if (commande.etat === 'annulee') {
      throw new Refus('COMMANDE_ANNULEE', 'Cette commande a été annulée.')
    }
    await changerEtatCommande(connexion, id, etat)
    return lireCommandes(connexion, commande.venteId)
  })
}
