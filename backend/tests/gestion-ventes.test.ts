import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { creerApp } from '../src/app.ts'
import { migrer } from '../src/base/migrer.ts'
import { empreinteMotDePasse } from '../src/services/mot-de-passe.ts'
import { ouvrirSession } from '../src/services/session.ts'
import { creerVente } from './creer-vente.ts'

const MOT_DE_PASSE = 'k7mp-x4qd-9wtr-h2nb'
const EMPREINTE = empreinteMotDePasse(MOT_DE_PASSE)
const MAINTENANT = new Date('2027-01-02T12:00:00-10:00')

const VENTE = {
  cleEnvoi: '3f0c2a9e-5b1d-4c7a-9e42-8d6f1b2a7c30',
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

const app = (maintenant = MAINTENANT) =>
  creerApp({ base, maintenant: () => maintenant, empreinteMotDePasse: EMPREINTE })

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
        cle_envoi: VENTE.cleEnvoi,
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

  it('R17 : le même envoi reçu deux fois ne prépare qu’une vente', async () => {
    for (let i = 0; i < 2; i++) {
      const reponse = await envoyer(VENTE)
      expect(reponse.status).toBe(201)
      expect(await reponse.json()).toEqual({ id: 1 })
    }

    expect(await lire('vente')).toHaveLength(1)
    expect(await lire('formule')).toHaveLength(2)
    await envoyer({ ...VENTE, cleEnvoi: randomUUID() })
    expect(await lire('vente')).toHaveLength(2)
  })

  it('R17 : retrouve une vente déjà préparée, même renvoyée après sa date limite', async () => {
    await envoyer(VENTE)
    const renvoyer = (cleEnvoi: string) =>
      app(new Date(VENTE.dateLimite)).request('/api/gestion/ventes', {
        method: 'POST',
        headers: { Cookie },
        body: JSON.stringify({ ...VENTE, cleEnvoi }),
      })

    const reponse = await renvoyer(VENTE.cleEnvoi)

    expect(reponse.status).toBe(201)
    expect(await reponse.json()).toEqual({ id: 1 })
    expect((await renvoyer(randomUUID())).status).toBe(400)
    expect(await lire('vente')).toHaveLength(1)
  })

  it.each([undefined, 'abc'])('R17 : refuse un envoi avec la clé « %s »', async (cleEnvoi) => {
    await attendreRefus({ ...VENTE, cleEnvoi }, { cleEnvoi: 'La demande est incomplète.' })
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
        cleEnvoi: VENTE.cleEnvoi,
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

/** GET /api/gestion/ventes, ou une action sur une vente : `POST /1/ouverture`. */
const agir = (action = 'GET ', maintenant?: Date) => {
  const [method, chemin] = action.split(' ')
  return app(maintenant).request(`/api/gestion/ventes${chemin}`, { method, headers: { Cookie } })
}

const etats = async () => (await lire('vente')).map((vente) => (vente as { etat: string }).etat)

const LIMITE = new Date('2027-01-06T20:00:00-10:00')
const JUSTE_AVANT = new Date(LIMITE.getTime() - 1000)

describe('GET /api/gestion/ventes', () => {
  it('donne toutes les ventes, la plus récente en premier', async () => {
    await creerVente(base, { plat: 'Poulet citron', etat: 'fermee', restantes: 0 })
    await envoyer({ ...VENTE, dateVente: '2027-01-15' })
    await creerVente(base, { plat: 'Thon grillé' })

    const ventes = (await (await agir()).json()) as unknown[]

    expect(ventes).toMatchObject([
      { id: 2, dateVente: '2027-01-15', etat: 'preparee', partsRestantes: 20 },
      { id: 3, plat: 'Thon grillé', etat: 'ouverte', partsRestantes: 12 },
      { id: 1, plat: 'Poulet citron', etat: 'fermee', partsRestantes: 0 },
    ])
    expect(ventes[1]).toEqual({
      id: 3,
      plat: 'Thon grillé',
      dateVente: '2027-01-08',
      dateLimite: '2027-01-07T06:00:00.000Z',
      limitePassee: false,
      etat: 'ouverte',
      partsTotal: 20,
      partsRestantes: 12,
      livraison: { fraisXpf: 100, offerteDes: 3 },
      formules: [
        { id: 5, nom: 'avec riz', prixXpf: 1000 },
        { id: 6, nom: 'sans riz', prixXpf: 1300 },
      ],
    })
  })

  it('R04 : dit si la date limite est passée, à l’heure du serveur', async () => {
    await creerVente(base)

    expect(await (await agir('GET ', JUSTE_AVANT)).json()).toMatchObject([{ limitePassee: false }])
    expect(await (await agir('GET ', LIMITE)).json()).toMatchObject([{ limitePassee: true }])
  })
})

describe('Ouvrir, fermer et supprimer une vente', () => {
  it('R05 : ouvre une vente aux clients, puis la ferme, et un renvoi ne change rien', async () => {
    await envoyer(VENTE)

    for (const [action, etat, statutClient] of [
      ['POST /1/ouverture', 'ouverte', 200],
      ['POST /1/fermeture', 'fermee', 404],
    ] as const) {
      for (const reponse of [await agir(action), await agir(action)]) {
        expect(reponse.status).toBe(200)
        expect(await reponse.json()).toMatchObject([{ id: 1, etat }])
      }
      expect((await app().request('/api/vente')).status).toBe(statutClient)
    }
  })

  it('R04 : la fermeture garde les commandes reçues avant, et refuse les suivantes', async () => {
    await creerVente(base, { restantes: 12 })
    const commander = () =>
      app().request('/api/commandes', {
        method: 'POST',
        body: JSON.stringify({
          cleEnvoi: randomUUID(),
          nomClient: 'Client Exemple',
          telephone: '87000000',
          remise: 'maroe',
          lieuDepose: null,
          lignes: [{ formuleId: 1, quantite: 2 }],
        }),
      })
    expect((await commander()).status).toBe(201)

    expect(await (await agir('POST /1/fermeture')).json()).toMatchObject([{ partsRestantes: 10 }])

    expect(await (await commander()).json()).toMatchObject({ code: 'AUCUNE_VENTE' })
    const { rows } = await base.query('SELECT vente_id, etat FROM commande')
    expect(rows).toEqual([{ vente_id: 1, etat: 'enregistree' }])
    expect(await lire('vente')).toMatchObject([{ etat: 'fermee', parts_restantes: 10 }])
  })

  it.each(['preparee', 'fermee'])('R04 : ouvre une vente %s jusqu’à sa date limite', async (etat) => {
    await creerVente(base, { etat })

    const tropTard = await agir('POST /1/ouverture', LIMITE)
    expect(tropTard.status).toBe(409)
    expect(await tropTard.json()).toMatchObject({ code: 'DATE_LIMITE_PASSEE' })
    expect(await etats()).toEqual([etat])

    expect((await agir('POST /1/ouverture', JUSTE_AVANT)).status).toBe(200)
    expect(await etats()).toEqual(['ouverte'])
  })

  it('supprime une vente préparée avec ses formules', async () => {
    await envoyer(VENTE)

    const reponse = await agir('DELETE /1')

    expect(reponse.status).toBe(200)
    expect(await reponse.json()).toEqual([])
    expect(await lire('formule')).toEqual([])
  })

  it.each([
    ['R05 : ouvrir une deuxième vente', 'POST /2/ouverture', 409, 'VENTE_DEJA_OUVERTE'],
    ['fermer une vente jamais ouverte', 'POST /2/fermeture', 409, 'VENTE_PAS_OUVERTE'],
    ['supprimer une vente ouverte', 'DELETE /1', 409, 'SUPPRESSION_IMPOSSIBLE'],
    ['supprimer une vente fermée', 'DELETE /3', 409, 'SUPPRESSION_IMPOSSIBLE'],
    ['ouvrir une vente inconnue', 'POST /99/ouverture', 404, 'VENTE_INCONNUE'],
    ['fermer un numéro abîmé', 'POST /1abc/fermeture', 404, 'VENTE_INCONNUE'],
    ['supprimer un numéro abîmé', 'DELETE /-1', 404, 'VENTE_INCONNUE'],
  ])('refuse : %s', async (_cas, action, statut, code) => {
    for (const etat of ['ouverte', 'preparee', 'fermee']) await creerVente(base, { etat })

    const reponse = await agir(action)

    expect(reponse.status).toBe(statut)
    expect(await reponse.json()).toEqual({ code, message: expect.any(String) })
    expect(await etats()).toEqual(['ouverte', 'preparee', 'fermee'])
  })
})
