import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { creerApp } from '../src/app.ts'
import { migrer } from '../src/base/migrer.ts'
import { empreinteMotDePasse } from '../src/services/mot-de-passe.ts'
import { ouvrirSession } from '../src/services/session.ts'

const MOT_DE_PASSE = 'k7mp-x4qd-9wtr-h2nb'
const EMPREINTE = empreinteMotDePasse(MOT_DE_PASSE)
const MAINTENANT = new Date('2027-01-02T12:00:00-10:00')

const VENTE = {
  plat: 'Porc au caramel',
  dateVente: '2027-01-08',
  dateLimite: '2027-01-06T20:00:00-10:00',
  parts: 20,
  livraison: { fraisXpf: 100, offerteDes: 3 },
  formules: [
    { nom: 'avec riz', prixXpf: 1000 },
    { nom: 'sans riz', prixXpf: 1300 },
  ],
}

let base: PGlite
let Cookie: string

beforeAll(async () => {
  base = new PGlite()
  await migrer(base)
  const session = await ouvrirSession(base, MOT_DE_PASSE, EMPREINTE, MAINTENANT)
  Cookie = `session_gestion=${session!.jeton}`
}, 30_000)

beforeEach(async () => {
  await base.exec('TRUNCATE vente RESTART IDENTITY CASCADE')
})

afterAll(async () => {
  await base.close()
})

const app = () => creerApp({ base, maintenant: () => MAINTENANT, empreinteMotDePasse: EMPREINTE })

const envoyerTexte = (body: string, headers: Record<string, string> = { Cookie }) =>
  app().request('/api/gestion/ventes', { method: 'POST', headers, body })

const envoyer = (corps: unknown) => envoyerTexte(JSON.stringify(corps))

const lire = async (table: 'vente' | 'formule') =>
  (await base.query(`SELECT * FROM ${table} ORDER BY id`)).rows

/** La vente est refusée avec ces messages, et rien n'est enregistré. */
async function attendreRefus(corps: unknown, champs: Record<string, unknown>) {
  const reponse = await envoyer(corps)

  expect(reponse.status).toBe(400)
  expect(await reponse.json()).toEqual({
    code: 'DEMANDE_INVALIDE',
    message: 'Certains champs sont à corriger.',
    champs,
  })
  expect(await lire('vente')).toEqual([])
}

describe('POST /api/gestion/ventes', () => {
  it('R02, R03, R11 : prépare une vente avec toutes ses parts, que les clients ne voient pas', async () => {
    const reponse = await envoyer(VENTE)

    expect(reponse.status).toBe(201)
    expect(await reponse.json()).toEqual({ id: 1 })
    expect(await lire('vente')).toEqual([
      {
        id: 1,
        plat: 'Porc au caramel',
        date_vente: new Date('2027-01-08'),
        date_limite: new Date('2027-01-06T20:00:00-10:00'),
        etat: 'preparee',
        parts_total: 20,
        parts_restantes: 20,
        frais_livraison_xpf: 100,
        livraison_offerte_des: 3,
      },
    ])
    expect(await lire('formule')).toMatchObject([
      { vente_id: 1, nom: 'avec riz', prix_xpf: 1000 },
      { vente_id: 1, nom: 'sans riz', prix_xpf: 1300 },
    ])
    expect((await app().request('/api/vente')).status).toBe(404)
  })

  it('R11 : accepte une livraison gratuite, ou jamais offerte', async () => {
    await envoyer({ ...VENTE, livraison: { fraisXpf: 0, offerteDes: null } })

    expect(await lire('vente')).toMatchObject([
      { frais_livraison_xpf: 0, livraison_offerte_des: null },
    ])
  })

  it('R03 : refuse une vente sans formule', async () => {
    await attendreRefus({ ...VENTE, formules: [] }, { formules: 'Ajoutez au moins une formule.' })
  })

  it('R03 : refuse deux formules du même nom, sans regarder les majuscules ni les espaces', async () => {
    const formules = [...VENTE.formules, { nom: ' Avec Riz ', prixXpf: 900 }]

    await attendreRefus(
      { ...VENTE, formules },
      { 'formules.2.nom': 'Une autre formule porte déjà ce nom.' },
    )
  })

  it('R02, R10 : signale en une fois tous les champs à corriger', async () => {
    await attendreRefus(
      {
        plat: ' ',
        dateVente: '2027-02-29',
        dateLimite: '2027-01-06T20:00',
        parts: 0,
        livraison: { fraisXpf: -1, offerteDes: 0 },
        formules: [
          { nom: '', prixXpf: 999.5 },
          { nom: 'sans riz', prixXpf: '1300' },
        ],
      },
      {
        plat: 'Indiquez le plat.',
        dateVente: 'Indiquez le jour de la vente.',
        dateLimite: "Indiquez la date et l'heure limites.",
        parts: 'Indiquez un nombre entier, entre 1 et 1000.',
        'livraison.fraisXpf': 'Indiquez un nombre entier, entre 0 et 100000.',
        'livraison.offerteDes': 'Indiquez un nombre entier, entre 1 et 1000.',
        'formules.0.nom': 'Indiquez le nom de la formule.',
        'formules.0.prixXpf': 'Indiquez un nombre entier, entre 1 et 100000.',
        'formules.1.prixXpf': 'Indiquez un nombre entier, entre 1 et 100000.',
      },
    )
  })

  it.each([
    [
      'une limite passée et deux formules du même nom',
      { dateLimite: '2027-01-01T20:00:00-10:00', formules: [VENTE.formules[0], { nom: 'Avec riz', prixXpf: 0 }] },
      {
        dateLimite: 'Cette date limite est déjà passée.',
        'formules.1.nom': 'Une autre formule porte déjà ce nom.',
        'formules.1.prixXpf': 'Indiquez un nombre entier, entre 1 et 100000.',
      },
    ],
    [
      'une limite après la vente',
      { dateLimite: '2027-01-09T00:00:00-10:00' },
      { dateLimite: 'La date limite est au plus tard le jour de la vente.' },
    ],
  ])('R03, R04 : signale %s, même si un autre champ est mal rempli', async (_cas, valeurs, champs) => {
    await attendreRefus({ ...VENTE, plat: '', ...valeurs }, { plat: 'Indiquez le plat.', ...champs })
  })

  it.each([
    ['R04 : une limite à l’instant même', '2027-01-02T12:00:00-10:00', 'Cette date limite est déjà passée.'],
    ['R04 : une limite le lendemain de la vente', '2027-01-09T00:00:00-10:00', 'La date limite est au plus tard le jour de la vente.'],
  ])('%s, refusée', async (_cas, dateLimite, message) => {
    await attendreRefus({ ...VENTE, dateLimite }, { dateLimite: message })
  })

  it('accepte une limite jusqu’à la dernière minute du jour de la vente, à Tahiti', async () => {
    expect((await envoyer({ ...VENTE, dateLimite: '2027-01-08T23:59:00-10:00' })).status).toBe(201)
  })

  it.each(['', '{', 'null', '[]', '{"formules":[null]}'])('refuse le corps « %s » avec un 400', async (corps) => {
    expect((await envoyerTexte(corps)).status).toBe(400)
  })

  it('R14 : demande une session', async () => {
    expect((await envoyerTexte(JSON.stringify(VENTE), {})).status).toBe(401)
    expect(await lire('vente')).toEqual([])
  })
})
