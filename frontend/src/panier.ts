import type { Formule, Livraison } from './vente.ts'

/** Les parts choisies, par formule : { 1: 2 } veut dire 2 parts de la formule 1. */
export type Choix = Record<number, number>

export type Remise = 'maroe' | 'fare' | 'parea'

export const NOMS_REMISE: Record<Remise, string> = {
  maroe: 'Retrait à Maroe',
  fare: 'Livraison vers Fare',
  parea: 'Livraison vers Parea',
}

export function nombreDeParts(choix: Choix) {
  return Object.values(choix).reduce((somme, parts) => somme + parts, 0)
}

/** R11 : le même calcul que le serveur, pour l'affichage seulement. */
export function fraisDeLivraison(remise: Remise, parts: number, { fraisXpf, offerteDes }: Livraison) {
  if (remise === 'maroe') return 0
  return offerteDes !== null && parts >= offerteDes ? 0 : fraisXpf
}

/** R09 : une indication pour le client. Le serveur recalcule le vrai total. */
export function total(choix: Choix, formules: Formule[], remise: Remise, livraison: Livraison) {
  const plats = formules.reduce((somme, { id, prixXpf }) => somme + (choix[id] ?? 0) * prixXpf, 0)
  return plats + fraisDeLivraison(remise, nombreDeParts(choix), livraison)
}

/** Les parts des formules proposées : une vente remplacée laisse de côté les autres (R07). */
export function proposes(choix: Choix, formules: Formule[]): Choix {
  return Object.fromEntries(formules.filter(({ id }) => choix[id] !== undefined).map(({ id }) => [id, choix[id]!]))
}

/** Ajoute ou retire une part, sans descendre sous 0 (R06) ni dépasser les parts restantes (R07). */
export function changer(choix: Choix, formuleId: number, ecart: 1 | -1, restantes: number): Choix {
  const actuel = choix[formuleId] ?? 0
  if (ecart < 0 && actuel === 0) return choix
  if (ecart > 0 && nombreDeParts(choix) >= restantes) return choix
  return { ...choix, [formuleId]: actuel + ecart }
}

/** « 2 avec riz, 1 sans riz » : les parts choisies, dans l'ordre des formules. */
export function resume(choix: Choix, formules: Formule[]) {
  return formules
    .filter(({ id }) => (choix[id] ?? 0) > 0)
    .map(({ id, nom }) => `${choix[id]} ${nom}`)
    .join(', ')
}
