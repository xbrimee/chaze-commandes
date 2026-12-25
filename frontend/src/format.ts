import type { Remise } from './panier.ts'
import type { Livraison } from './vente.ts'

// Une espace insécable garde « 1 000 F » ou « 20 h » sur une seule ligne.
const _ = '\u00a0'

/** « vendredi 8 janvier » donne « Vendredi 8 janvier ». */
export const majuscule = (texte: string) => texte.charAt(0).toUpperCase() + texte.slice(1)

/** 1300 donne « 1 300 F » (R10). */
export function prix(xpf: number) {
  const chiffres = String(xpf).replace(/\B(?=(\d{3})+$)/g, _)
  return `${chiffres}${_}F`
}

const jour = (timeZone: string) =>
  new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone })

/**
 * « 2027-01-08 » donne « vendredi 8 janvier ». Le jour n'a pas d'heure : il est
 * lu en heure universelle, pour ne pas glisser à la veille selon le fuseau.
 */
export function jourDeVente(date: string) {
  return jour('UTC').format(new Date(`${date}T00:00:00Z`))
}

const TAHITI = 'Pacific/Tahiti'
const heure = new Intl.DateTimeFormat('fr-FR', {
  hour: 'numeric',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: TAHITI,
})

/** La date limite en heure de Tahiti, quel que soit le fuseau du téléphone (R04). */
export function limite(iso: string) {
  const date = new Date(iso)
  const parts = heure.formatToParts(date)
  const h = Number(parts.find(({ type }) => type === 'hour')?.value)
  const min = parts.find(({ type }) => type === 'minute')?.value ?? '00'
  const horaire = min === '00' ? `${h}${_}h` : `${h}${_}h${_}${min}`
  return `${jour(TAHITI).format(date)}, ${horaire}`
}

/** R11 : où et quand le client retrouve sa commande. La vente n'a pas d'heure de retrait. */
export function rendezVous(remise: Remise, dateVente: string) {
  const jour = jourDeVente(dateVente)
  return remise === 'maroe' ? `On vous attend à Maroe ${jour}.` : `On vous dépose votre commande ${jour}.`
}

/** R11 : le client paie au retrait ou à la livraison. */
export function aPayer(remise: Remise) {
  return remise === 'maroe' ? 'À payer sur place' : 'À payer à la livraison'
}

/** 1 et « part » donnent « 1 part », 3 donne « 3 parts ». */
export const compte = (n: number, mot: string) => `${n}${_}${mot}${n > 1 ? 's' : ''}`
const enParts = (n: number) => compte(n, 'part')

/** « 87000102 » donne « 87 00 01 02 » (R13). */
export const telephone = (chiffres: string) => chiffres.replace(/\B(?=(\d{2})+$)/g, _)

export function partsRestantes(parts: number) {
  if (parts === 0) return 'Plus de part'
  return parts === 1 ? `1${_}part restante` : `${parts}${_}parts restantes`
}

/** Pour Chaze : 12 sur 20 donne « Reste 12 parts sur 20 » (R02). */
export const reste = (parts: number, total: number) => `Reste ${enParts(parts)} sur ${total}`

/** R11 : le prix de la livraison, et quand elle est offerte. */
export function livraison({ fraisXpf, offerteDes }: Livraison) {
  if (fraisXpf === 0) return 'Livraison offerte vers Fare et Parea.'
  const offerte = offerteDes === null ? '' : `, offerte dès ${enParts(offerteDes)}`
  return `Livraison vers Fare et Parea : ${prix(fraisXpf)}${offerte}.`
}
