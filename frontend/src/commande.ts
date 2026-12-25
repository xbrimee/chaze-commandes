import type { Choix, Remise } from './panier.ts'

/** Ce que `POST /api/commandes` attend (voir backend/README.md). Aucun prix : le serveur calcule (R09). */
export type Demande = {
  cleEnvoi: string
  nomClient: string
  telephone: string
  remise: Remise
  lieuDepose: string | null
  lignes: { formuleId: number; quantite: number }[]
}

export type Coordonnees = { nom: string; telephone: string }

/** La longueur que le serveur accepte, après retrait des espaces autour. */
export const NOM_MAX = 100

export type ErreursCoordonnees = Partial<Record<keyof Coordonnees, string>>

/**
 * R13 : 8 chiffres qui commencent par 87, 88 ou 89, ou null. Les espaces, les points,
 * les tirets et l'indicatif +689 sont retirés, comme sur le serveur.
 */
export function telephoneLu(saisi: string) {
  const chiffres = saisi.replace(/[\s.-]/g, '').replace(/^(\+|00)689/, '')
  return /^8[789]\d{6}$/.test(chiffres) ? chiffres : null
}

/** Les messages à montrer sous chaque champ. Le serveur refait les mêmes contrôles. */
export function verifierCoordonnees({ nom, telephone }: Coordonnees) {
  const erreurs: ErreursCoordonnees = {}
  if (!nom.trim()) erreurs.nom = 'Indiquez votre nom.'
  else if (nom.trim().length > NOM_MAX) erreurs.nom = 'Le nom est trop long.'
  if (!telephoneLu(telephone)) {
    erreurs.telephone = 'Indiquez un numéro à 8 chiffres qui commence par 87, 88 ou 89.'
  }
  return erreurs
}

/** La demande, sans sa clé d'envoi : les parts choisies et seulement les données utiles (R13). */
export function preparerDemande(
  choix: Choix,
  remise: Remise,
  lieu: string,
  { nom, telephone }: Coordonnees,
): Omit<Demande, 'cleEnvoi'> {
  return {
    nomClient: nom.trim(),
    telephone: telephoneLu(telephone) ?? telephone,
    remise,
    lieuDepose: remise === 'maroe' ? null : lieu.trim(),
    lignes: Object.entries(choix)
      .filter(([, quantite]) => quantite > 0)
      .map(([formuleId, quantite]) => ({ formuleId: Number(formuleId), quantite })),
  }
}

/** Une clé d'envoi, et la commande ou la vente pour laquelle elle a été créée. */
export type Cle = { cle: string; contenu: string }

/**
 * R17 : la même demande renvoyée, après une coupure par exemple, garde sa clé, et le
 * serveur ne l'enregistre qu'une fois. Une demande changée reçoit une nouvelle clé.
 */
export function cleEnvoi(
  precedente: Cle | null,
  contenu: string,
  nouvelle: () => string = uuid,
): Cle {
  return precedente?.contenu === contenu ? precedente : { cle: nouvelle(), contenu }
}

/** Une clé au hasard. Hors https, pour un essai sur téléphone par le Wi-Fi, randomUUID n'existe pas. */
function uuid() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const octets = crypto.getRandomValues(new Uint8Array(16))
  octets[6] = (octets[6]! & 0x0f) | 0x40 // version 4
  octets[8] = (octets[8]! & 0x3f) | 0x80 // variante RFC 9562
  const hex = Array.from(octets, (octet) => octet.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}
