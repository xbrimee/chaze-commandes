import type { Base } from '../base/base.ts'
import { ajouterCommande, type Commande } from '../depots/commande.ts'
import {
  reserverParts,
  trouverVenteOuverte,
  type Formule,
  type VenteOuverte,
} from '../depots/vente.ts'

// Bien plus que le stock d'une vente. Au-delà, un total pourrait devenir inexact.
const QUANTITE_MAX = 1000

export type LigneDemandee = { formuleId: number; quantite: number }

/** Une règle de gestion refuse la commande. Le message peut être montré au client. */
export class CommandeRefusee extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/**
 * Calcule le total avec les prix enregistrés (R09). `formules` contient
 * seulement celles de la vente : une formule d'une autre vente est inconnue.
 */
export function calculerCommande(demande: LigneDemandee[], formules: Formule[]) {
  if (demande.length === 0) {
    throw new CommandeRefusee('COMMANDE_VIDE', 'Choisissez au moins une part.')
  }
  const dejaVues = new Set<number>()

  const lignes = demande.map(({ formuleId, quantite }) => {
    if (!Number.isInteger(quantite) || quantite < 1 || quantite > QUANTITE_MAX) {
      throw new CommandeRefusee(
        'QUANTITE_INVALIDE',
        `Le nombre de parts doit être un nombre entier, entre 1 et ${QUANTITE_MAX}.`,
      )
    }
    if (dejaVues.has(formuleId)) {
      throw new CommandeRefusee('FORMULE_EN_DOUBLE', 'La même formule est envoyée deux fois.')
    }
    dejaVues.add(formuleId)

    const formule = formules.find(({ id }) => id === formuleId)
    if (!formule) {
      throw new CommandeRefusee('FORMULE_INCONNUE', "Cette formule n'est pas proposée à cette vente.")
    }
    return { formuleId, quantite, prixUnitaireXpf: formule.prixXpf }
  })

  const totalXpf = lignes.reduce(
    (total, ligne) => total + ligne.quantite * ligne.prixUnitaireXpf,
    0,
  )
  return { lignes, totalXpf }
}

export type DemandeCommande = Pick<
  Commande,
  'cleEnvoi' | 'nomClient' | 'telephone' | 'remise' | 'lieuDepose'
> & { lignes: LigneDemandee[] }

/**
 * Réserve les parts et enregistre la commande dans une seule transaction :
 * un refus ou une erreur annule tout (R07).
 */
export async function enregistrerCommande(base: Base, demande: DemandeCommande, maintenant: Date) {
  if (demande.remise !== 'maroe' && !demande.lieuDepose?.trim()) {
    throw new CommandeRefusee('LIEU_MANQUANT', 'Précisez où déposer votre commande.')
  }
  return base.transaction(async (connexion) => {
    const vente = await trouverVenteOuverte(connexion)
    if (!vente) throw expliquerRefus(null, maintenant)

    const commande = calculerCommande(demande.lignes, vente.formules)
    const parts = commande.lignes.reduce((total, { quantite }) => total + quantite, 0)

    if (!(await reserverParts(connexion, vente.id, parts, maintenant))) {
      // La vente est relue : un autre client a pu prendre des parts entre-temps.
      throw expliquerRefus(await trouverVenteOuverte(connexion), maintenant)
    }
    await ajouterCommande(connexion, {
      ...demande,
      ...commande,
      venteId: vente.id,
      creeeLe: maintenant,
    })
    return commande
  })
}

function expliquerRefus(vente: VenteOuverte | null, maintenant: Date) {
  if (!vente) {
    return new CommandeRefusee('AUCUNE_VENTE', "Aucune vente n'est ouverte pour le moment.")
  }
  if (maintenant >= vente.dateLimite) {
    return new CommandeRefusee('COMMANDES_FERMEES', 'Les commandes sont fermées.')
  }
  const { partsRestantes } = vente
  return new CommandeRefusee(
    'PARTS_INSUFFISANTES',
    partsRestantes === 0
      ? 'Il ne reste plus de part.'
      : `Il ne reste que ${partsRestantes} part${partsRestantes > 1 ? 's' : ''}.`,
  )
}
