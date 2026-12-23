import { describe, expect, it } from 'vitest'
import { changer, fraisDeLivraison, nombreDeParts, proposes, resume, total } from '../src/panier.ts'

const FORMULES = [
  { id: 1, nom: 'avec riz', prixXpf: 1000 },
  { id: 2, nom: 'sans riz', prixXpf: 1300 },
]
const LIVRAISON = { fraisXpf: 100, offerteDes: 3 }

describe('Le panier', () => {
  it('R06 : compte les parts de toutes les formules', () => {
    expect(nombreDeParts({ 1: 2, 2: 1 })).toBe(3)
    expect(nombreDeParts({})).toBe(0)
  })

  it('R09 : 2 parts avec riz et 1 sans riz retirées à Maroe font 3 300 F', () => {
    expect(total({ 1: 2, 2: 1 }, FORMULES, 'maroe', LIVRAISON)).toBe(3300)
  })

  it('R11 : 2 parts livrées font 2 000 + 100 = 2 100 F', () => {
    expect(total({ 1: 2 }, FORMULES, 'fare', LIVRAISON)).toBe(2100)
  })

  it('R11 : 3 parts livrées, toutes formules confondues, ont la livraison offerte', () => {
    expect(total({ 1: 2, 2: 1 }, FORMULES, 'parea', LIVRAISON)).toBe(3300)
  })
})

describe('Les frais de livraison', () => {
  it('R11 : un retrait à Maroe est gratuit', () => {
    expect(fraisDeLivraison('maroe', 1, LIVRAISON)).toBe(0)
  })

  it('R11 : une livraison coûte ses frais sous le seuil, et rien à partir du seuil', () => {
    expect(fraisDeLivraison('fare', 2, LIVRAISON)).toBe(100)
    expect(fraisDeLivraison('fare', 3, LIVRAISON)).toBe(0)
  })

  it("R11 : sans seuil, la livraison n'est jamais offerte", () => {
    expect(fraisDeLivraison('parea', 20, { fraisXpf: 100, offerteDes: null })).toBe(100)
  })
})

describe('Changer ses parts', () => {
  it('ajoute et retire une part', () => {
    expect(changer({}, 1, +1, 12)).toEqual({ 1: 1 })
    expect(changer({ 1: 2 }, 1, -1, 12)).toEqual({ 1: 1 })
  })

  it('R06 : ne descend jamais sous 0', () => {
    expect(changer({ 1: 0 }, 1, -1, 12)).toEqual({ 1: 0 })
  })

  it('R07 : ne dépasse jamais les parts restantes, toutes formules confondues', () => {
    expect(changer({ 1: 1, 2: 1 }, 2, +1, 2)).toEqual({ 1: 1, 2: 1 })
  })
})

describe('Le résumé des parts', () => {
  it('donne les parts choisies, dans l’ordre des formules', () => {
    expect(resume({ 2: 1, 1: 2 }, FORMULES)).toBe('2 avec riz, 1 sans riz')
  })

  it('laisse de côté les formules sans part', () => {
    expect(resume({ 1: 0, 2: 3 }, FORMULES)).toBe('3 sans riz')
  })
})

describe('Une vente remplacée', () => {
  it('R07 : garde seulement les parts des formules encore proposées', () => {
    expect(proposes({ 1: 2, 3: 1 }, FORMULES)).toEqual({ 1: 2 })
  })
})
