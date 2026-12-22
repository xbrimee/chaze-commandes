import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { creerVenteExemple } from '../src/base/exemple.ts'
import { migrer } from '../src/base/migrer.ts'
import { lireVenteEnCours } from '../src/services/vente.ts'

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

// Le dimanche 20 décembre 2026 à 15 h à Tahiti.
const MAINTENANT = new Date('2026-12-20T15:00:00-10:00')

describe("La vente d'exemple", () => {
  it('est ouverte, avec ses formules et sa livraison, et on peut commander', async () => {
    await creerVenteExemple(base, MAINTENANT)

    expect(await lireVenteEnCours(base, MAINTENANT)).toMatchObject({
      plat: 'Porc au caramel',
      partsRestantes: 20,
      commandesOuvertes: true,
      livraison: { fraisXpf: 100, offerteDes: 3 },
      formules: [
        { nom: 'avec riz', prixXpf: 1000 },
        { nom: 'sans riz', prixXpf: 1300 },
      ],
    })
  })

  it('R04 : ferme dans 7 jours à 20 h à Tahiti, et a lieu 2 jours après', async () => {
    await creerVenteExemple(base, MAINTENANT)

    expect(await lireVenteEnCours(base, MAINTENANT)).toMatchObject({
      dateVente: '2026-12-29',
      dateLimite: new Date('2026-12-27T20:00:00-10:00'),
    })
  })

  it('R05 : relancée, elle remplace la vente ouverte au lieu d’en ouvrir une deuxième', async () => {
    await creerVenteExemple(base, MAINTENANT)
    await creerVenteExemple(base, MAINTENANT)

    const { rows } = await base.query<{ etat: string }>('SELECT etat FROM vente ORDER BY id')
    expect(rows.map(({ etat }) => etat)).toEqual(['fermee', 'ouverte'])
  })
})
