import { describe, expect, it } from 'vitest'
import { aPayer, jourDeVente, limite, livraison, partsRestantes, prix, rendezVous, reste, telephone } from '../src/format.ts'

// Une espace insécable garde « 1 000 F » ou « 20 h » sur une seule ligne.
const _ = '\u00a0'

describe('Les prix', () => {
  it.each([
    [100, `100${_}F`],
    [1000, `1${_}000${_}F`],
    [20_100, `20${_}100${_}F`],
    [1_000_000, `1${_}000${_}000${_}F`],
  ])('R10 : %i XPF s’écrit « %s »', (xpf, attendu) => {
    expect(prix(xpf)).toBe(attendu)
  })
})

describe('Les dates', () => {
  it('le jour de la vente ne dépend pas du fuseau', () => {
    expect(jourDeVente('2027-01-08')).toBe('vendredi 8 janvier')
  })

  it('R04 : la date limite est donnée en heure de Tahiti', () => {
    // 6 h le jeudi 7 en heure universelle, c'est 20 h le mercredi 6 à Tahiti.
    expect(limite('2027-01-07T06:00:00.000Z')).toBe(`mercredi 6 janvier, 20${_}h`)
  })

  it('R04 : les minutes sont écrites quand il y en a', () => {
    expect(limite('2027-01-07T04:30:00.000Z')).toBe(`mercredi 6 janvier, 18${_}h${_}30`)
  })
})

describe('Les parts restantes', () => {
  it.each([
    [12, `12${_}parts restantes`],
    [1, `1${_}part restante`],
    [0, 'Plus de part'],
  ])('%i part(s) : « %s »', (parts, attendu) => {
    expect(partsRestantes(parts)).toBe(attendu)
  })
})

describe('Le stock vu par Chaze', () => {
  it.each([
    [12, `Reste 12${_}parts sur 20`],
    [1, `Reste 1${_}part sur 20`],
    [0, `Reste 0${_}part sur 20`],
  ])('R02 : %i sur 20, « %s »', (parts, attendu) => {
    expect(reste(parts, 20)).toBe(attendu)
  })
})

describe('Le rendez-vous', () => {
  it.each([
    ['maroe', 'On vous attend à Maroe vendredi 8 janvier.', 'À payer sur place'],
    ['fare', 'On vous dépose votre commande vendredi 8 janvier.', 'À payer à la livraison'],
    ['parea', 'On vous dépose votre commande vendredi 8 janvier.', 'À payer à la livraison'],
  ] as const)('R11 : pour « %s », dit où et quand, et comment payer', (remise, phrase, paiement) => {
    expect(rendezVous(remise, '2027-01-08')).toBe(phrase)
    expect(aPayer(remise)).toBe(paiement)
  })
})

it('écrit un numéro de téléphone par groupes de deux chiffres', () => {
  expect(telephone('87000102')).toBe(`87${_}00${_}01${_}02`)
})

describe('La livraison', () => {
  it('R11 : donne le prix et le nombre de parts à partir duquel elle est offerte', () => {
    expect(livraison({ fraisXpf: 100, offerteDes: 3 })).toBe(
      `Livraison vers Fare et Parea : 100${_}F, offerte dès 3${_}parts.`,
    )
  })

  it('R11 : accorde « part » quand elle est offerte dès 1 part', () => {
    expect(livraison({ fraisXpf: 100, offerteDes: 1 })).toBe(
      `Livraison vers Fare et Parea : 100${_}F, offerte dès 1${_}part.`,
    )
  })

  it("R11 : sans nombre de parts, elle n'est jamais offerte", () => {
    expect(livraison({ fraisXpf: 100, offerteDes: null })).toBe(
      `Livraison vers Fare et Parea : 100${_}F.`,
    )
  })

  it('R11 : sans frais, elle est toujours offerte', () => {
    expect(livraison({ fraisXpf: 0, offerteDes: 3 })).toBe('Livraison offerte vers Fare et Parea.')
  })
})
