import type { VenteDeGestion } from './vente.ts'

/** Ce qui est tapé dans le formulaire, tel quel : le serveur vérifie et explique chaque refus. */
export type Saisie = {
  plat: string
  dateVente: string
  limiteJour: string
  limiteHeure: string
  parts: string
  frais: string
  offerteDes: string
  formules: { nom: string; prix: string }[]
}

// Tahiti est à UTC−10 toute l'année : il n'y a pas d'heure d'été.
const DECALAGE_MS = -10 * 3_600_000

/** Une nouvelle vente reprend l'heure limite, les parts, les formules et la livraison de la dernière. */
export function saisieDepuis(derniere: VenteDeGestion | undefined): Saisie {
  const vide = { plat: '', dateVente: '', limiteJour: '' }
  if (!derniere) {
    return { ...vide, limiteHeure: '', parts: '', frais: '', offerteDes: '', formules: [{ nom: '', prix: '' }] }
  }
  const { dateLimite, partsTotal, livraison, formules } = derniere
  return {
    ...vide,
    limiteHeure: new Date(Date.parse(dateLimite) + DECALAGE_MS).toISOString().slice(11, 16),
    parts: String(partsTotal),
    frais: String(livraison.fraisXpf),
    offerteDes: livraison.offerteDes === null ? '' : String(livraison.offerteDes),
    formules: formules.map(({ nom, prixXpf }) => ({ nom, prix: String(prixXpf) })),
  }
}

/** « 1 300 » donne 1300. Le reste part tel quel, pour que le serveur le refuse (R10). */
function nombre(texte: string) {
  const chiffres = texte.replace(/\s/g, '')
  return /^\d{1,9}$/.test(chiffres) ? Number(chiffres) : texte
}

export type DemandeVente = ReturnType<typeof preparerVente>

/** Ce que `POST /api/gestion/ventes` attend. Les heures sont celles de Tahiti, même si le téléphone est réglé autrement. */
export function preparerVente(saisie: Saisie) {
  return {
    plat: saisie.plat.trim(),
    dateVente: saisie.dateVente,
    dateLimite: `${saisie.limiteJour}T${saisie.limiteHeure}:00-10:00`,
    parts: nombre(saisie.parts),
    livraison: {
      fraisXpf: nombre(saisie.frais),
      // Sans nombre de parts, la livraison n'est jamais offerte (R11).
      offerteDes: saisie.offerteDes.trim() === '' ? null : nombre(saisie.offerteDes),
    },
    formules: saisie.formules.map(({ nom, prix }) => ({ nom: nom.trim(), prixXpf: nombre(prix) })),
  }
}
