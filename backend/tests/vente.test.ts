import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { creerApp } from '../src/app.ts'
import { migrer } from '../src/base/migrer.ts'
import { creerVente } from './creer-vente.ts'

let base: PGlite

beforeAll(async () => {
  base = new PGlite()
  await migrer(base)
}, 30_000)

beforeEach(async () => {
  await base.exec('TRUNCATE vente RESTART IDENTITY CASCADE')
})

afterAll(async () => {
  await base.close()
})

function lireVente(heure = '2027-01-06T12:00:00-10:00') {
  return creerApp({ base, maintenant: () => new Date(heure) }).request('/api/vente')
}

describe('GET /api/vente', () => {
  it('renvoie le plat, les dates, les formules, la livraison et les parts restantes', async () => {
    await creerVente(base, { plat: 'Poulet citron', etat: 'fermee' })
    await creerVente(base)

    const reponse = await lireVente()

    expect(reponse.status).toBe(200)
    expect(await reponse.json()).toEqual({
      plat: 'Porc au caramel',
      dateVente: '2027-01-08',
      dateLimite: '2027-01-07T06:00:00.000Z',
      partsRestantes: 12,
      commandesOuvertes: true,
      formules: [
        { id: 3, nom: 'avec riz', prixXpf: 1000 },
        { id: 4, nom: 'sans riz', prixXpf: 1300 },
      ],
      livraison: { fraisXpf: 100, offerteDes: 3 },
    })
  })

  it('répond 404 avec un code et un message sans vente ouverte', async () => {
    await creerVente(base, { etat: 'preparee' })
    await creerVente(base, { etat: 'fermee' })

    const reponse = await lireVente()

    expect(reponse.status).toBe(404)
    expect(await reponse.json()).toEqual({
      code: 'AUCUNE_VENTE',
      message: "Aucune vente n'est ouverte pour le moment.",
    })
  })

  it.each([
    ['19 h 59', '2027-01-06T19:59:00-10:00', true],
    ['20 h 00', '2027-01-06T20:00:00-10:00', false],
  ])('R04 : limite à 20 h, état des commandes à %s', async (_nom, heure, attendu) => {
    await creerVente(base)

    const reponse = await lireVente(heure)

    expect(await reponse.json()).toMatchObject({ commandesOuvertes: attendu })
  })

  it.each([
    [1, true],
    [0, false],
  ])('R04 : avec %i part restante, commandes ouvertes : %s', async (restantes, attendu) => {
    await creerVente(base, { restantes })

    const reponse = await lireVente()

    expect(await reponse.json()).toMatchObject({
      partsRestantes: restantes,
      commandesOuvertes: attendu,
    })
  })
})
