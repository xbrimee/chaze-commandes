import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Base } from '../src/base/base.ts'
import { migrer } from '../src/base/migrer.ts'
import { annulerCommande, annulerPourClient } from '../src/services/annulation.ts'
import { enregistrerCommande } from '../src/services/commande.ts'
import { fermerVente, ouvrirVente } from '../src/services/etat-vente.ts'
import { preparerVente } from '../src/services/gestion-ventes.ts'
import { marquerRemise } from '../src/services/remise.ts'
import { creerVente } from './creer-vente.ts'
import { ouvrirPostgres } from './postgres-complet.ts'

// Ces tests vident la base : l'adresse a son propre nom, jamais celui d'une vraie base.
const adresse = process.env.TEST_DATABASE_URL

// Sans base, ils sont ignorés sur un ordinateur, mais jamais sur GitHub.
describe.skipIf(!adresse && !process.env.CI)('Des commandes au même instant', () => {
  let base: Base
  let fermer = async () => {}

  beforeAll(async () => {
    if (!adresse) throw new Error('TEST_DATABASE_URL est absente.')
    ;({ base, fermer } = ouvrirPostgres(adresse))
    await migrer(base)
  }, 30_000)

  beforeEach(async () => {
    await base.exec('TRUNCATE vente RESTART IDENTITY CASCADE')
  })

  afterAll(() => fermer())

  async function compterEnAttente() {
    const { rows } = await base.query<{ nombre: number }>(
      `SELECT count(*)::int AS nombre FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    )
    return rows[0]!.nombre
  }

  /** Une part avec riz, à retirer à Maroe. */
  const commander = (cleEnvoi: string = randomUUID()) =>
    enregistrerCommande(
      base,
      {
        cleEnvoi,
        nomClient: 'Client Exemple',
        telephone: '87000000',
        remise: 'maroe',
        lieuDepose: null,
        lignes: [{ formuleId: 1, quantite: 1 }],
      },
      new Date('2027-01-06T12:00:00-10:00'),
    )

  const annuler = (jeton: string) =>
    annulerCommande(base, jeton, new Date('2027-01-06T12:00:00-10:00'))

  /**
   * Bloque la vente, attend que toutes les actions soient arrivées devant,
   * puis la libère. Elles ont donc toutes lu le même stock avant de le changer.
   */
  async function lancerEnsemble<Resultat>(actions: (() => Promise<Resultat>)[]) {
    const { resultats } = await base.transaction(async (connexion) => {
      await connexion.query('SELECT id FROM vente FOR UPDATE')
      const enCours = Promise.allSettled(actions.map((action) => action()))
      await expect.poll(compterEnAttente, { timeout: 20_000 }).toBe(actions.length)
      // Dans un objet : seule, la promesse serait attendue avant de libérer la vente.
      return { resultats: enCours }
    })
    return resultats
  }

  /**
   * Bloque la commande, fait attendre les gestes devant l'un après l'autre, puis
   * la libère : la base les sert dans cet ordre.
   */
  async function lancerDansLOrdre(gestes: (() => Promise<unknown>)[]) {
    const { resultats } = await base.transaction(async (connexion) => {
      await connexion.query('SELECT id FROM commande FOR UPDATE')
      const enCours: Promise<PromiseSettledResult<unknown>[]>[] = []
      for (const geste of gestes) {
        enCours.push(Promise.allSettled([geste()]))
        await expect.poll(compterEnAttente, { timeout: 20_000 }).toBe(enCours.length)
      }
      return { resultats: Promise.all(enCours) }
    })
    return (await resultats).flat()
  }

  /** L'état de la seule commande, et les parts de sa vente. */
  async function lireCommandeEtParts() {
    const { rows } = await base.query(
      `SELECT c.etat, v.parts_restantes AS restantes
       FROM commande c JOIN vente v ON v.id = c.vente_id`,
    )
    return rows
  }

  async function commanderEnsemble(nombre: number, creerCle: () => string = randomUUID) {
    return lancerEnsemble(Array.from({ length: nombre }, () => () => commander(creerCle())))
  }

  it.each([
    { restantes: 1, commandes: 2, acceptees: 1 },
    { restantes: 20, commandes: 30, acceptees: 20 },
  ])(
    'R08 : $restantes part(s) et $commandes commandes : $acceptees acceptée(s)',
    async ({ restantes, commandes, acceptees }) => {
      await creerVente(base, { restantes })

      const resultats = await commanderEnsemble(commandes)

      const refus = resultats.filter((resultat) => resultat.status === 'rejected')
      expect(refus).toHaveLength(commandes - acceptees)
      for (const { reason } of refus) {
        expect(reason).toMatchObject({ code: 'PARTS_INSUFFISANTES' })
      }
      const { rows } = await base.query(
        `SELECT parts_restantes AS restantes, (SELECT count(*)::int FROM commande) AS enregistrees
         FROM vente`,
      )
      expect(rows).toEqual([{ restantes: 0, enregistrees: acceptees }])
    },
    30_000,
  )

  it('R17 : la dernière part demandée 5 fois par le même envoi, une seule commande', async () => {
    await creerVente(base, { restantes: 1 })
    const cleEnvoi = randomUUID()

    const resultats = await commanderEnsemble(5, () => cleEnvoi)

    // Les 5 envois reçoivent la même confirmation, avec le même jeton.
    const jetons = resultats.map((resultat) =>
      resultat.status === 'fulfilled' ? resultat.value.jeton : null,
    )
    expect(new Set(jetons).size).toBe(1)
    const confirmation = {
      jeton: jetons[0],
      lignes: [{ formuleId: 1, quantite: 1, prixUnitaireXpf: 1000 }],
      fraisLivraisonXpf: 0,
      totalXpf: 1000,
    }
    expect(resultats).toEqual(Array(5).fill({ status: 'fulfilled', value: confirmation }))
    const { rows } = await base.query(
      `SELECT parts_restantes AS restantes, (SELECT count(*)::int FROM commande) AS enregistrees
       FROM vente`,
    )
    expect(rows).toEqual([{ restantes: 0, enregistrees: 1 }])
  }, 30_000)

  it('R12 : deux annulations au même instant rendent les parts une seule fois', async () => {
    await creerVente(base, { restantes: 1 })
    const { jeton } = await commander()

    const resultats = await lancerEnsemble([() => annuler(jeton), () => annuler(jeton)])

    expect(resultats.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled'])
    const { rows } = await base.query('SELECT parts_restantes AS restantes FROM vente')
    expect(rows).toEqual([{ restantes: 1 }])
  }, 30_000)

  it('R08 : une annulation et deux commandes de la dernière part au même instant', async () => {
    await creerVente(base, { restantes: 1 })
    const { jeton } = await commander()

    const resultats = await lancerEnsemble<unknown>([
      () => annuler(jeton),
      () => commander(),
      () => commander(),
    ])

    // Selon l'ordre d'arrivée, la part rendue est reprise par une commande, ou reste libre.
    for (const resultat of resultats.slice(1)) {
      if (resultat.status === 'rejected') {
        expect(resultat.reason).toMatchObject({ code: 'PARTS_INSUFFISANTES' })
      }
    }
    const { rows } = await base.query<{ restantes: number; gardees: number }>(
      `SELECT parts_restantes AS restantes,
              (SELECT count(*)::int FROM commande WHERE etat <> 'annulee') AS gardees
       FROM vente`,
    )
    expect(resultats[0]!.status).toBe('fulfilled')
    expect(rows[0]!.restantes + rows[0]!.gardees).toBe(1)
  }, 30_000)

  it('R19 : refuse une annulation quand la vente ferme au même instant', async () => {
    await creerVente(base, { restantes: 1 })
    const { jeton } = await commander()

    const { annulation } = await base.transaction(async (connexion) => {
      await connexion.query(`UPDATE vente SET etat = 'fermee'`)
      const enCours = Promise.allSettled([annuler(jeton)])
      await expect.poll(compterEnAttente, { timeout: 20_000 }).toBe(1)
      return { annulation: enCours }
    })

    const [resultat] = await annulation
    expect(resultat).toMatchObject({ status: 'rejected', reason: { code: 'ANNULATION_FERMEE' } })
    const { rows } = await base.query(
      `SELECT v.parts_restantes AS restantes, c.etat
       FROM vente v JOIN commande c ON c.vente_id = v.id`,
    )
    expect(rows).toEqual([{ restantes: 0, etat: 'enregistree' }])
  }, 30_000)

  it.each(['le client annule', 'Chaze remet'])(
    'R12, R19 : %s en premier, et l’autre au même instant : un seul des deux passe',
    async (premier) => {
      await creerVente(base, { restantes: 1 })
      const { jeton } = await commander()
      const gestes = [() => annuler(jeton), () => marquerRemise(base, 1)]
      if (premier === 'Chaze remet') gestes.reverse()

      const resultats = await lancerDansLOrdre(gestes)

      const annulee = premier === 'le client annule'
      expect(resultats).toMatchObject([
        { status: 'fulfilled' },
        { reason: { code: annulee ? 'COMMANDE_ANNULEE' : 'ANNULATION_IMPOSSIBLE' } },
      ])
      expect(await lireCommandeEtParts()).toEqual([
        annulee ? { etat: 'annulee', restantes: 1 } : { etat: 'remise', restantes: 0 },
      ])
    },
    30_000,
  )

  it.each(['le client', 'Chaze'])(
    'R12 : %s annule en premier, et l’autre au même instant : les parts ne sont rendues qu’une fois',
    async (premier) => {
      await creerVente(base, { restantes: 1 })
      const { jeton } = await commander()
      const gestes = [() => annuler(jeton), () => annulerPourClient(base, 1)]
      if (premier === 'Chaze') gestes.reverse()

      const resultats = await lancerDansLOrdre(gestes)

      expect(resultats.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled'])
      expect(await lireCommandeEtParts()).toEqual([{ etat: 'annulee', restantes: 1 }])
    },
    30_000,
  )

  it.each(['annuler', 'remettre'])(
    'R12 : deux personnes dans la gestion, « %s » en premier : un seul des deux gestes passe',
    async (premier) => {
      await creerVente(base, { restantes: 1 })
      await commander()
      const gestes = [() => annulerPourClient(base, 1), () => marquerRemise(base, 1)]
      if (premier === 'remettre') gestes.reverse()

      const resultats = await lancerDansLOrdre(gestes)

      const annulee = premier === 'annuler'
      expect(resultats).toMatchObject([
        { status: 'fulfilled' },
        { reason: { code: annulee ? 'COMMANDE_ANNULEE' : 'COMMANDE_REMISE' } },
      ])
      expect(await lireCommandeEtParts()).toEqual([
        annulee ? { etat: 'annulee', restantes: 1 } : { etat: 'remise', restantes: 0 },
      ])
    },
    30_000,
  )

  it('R17 : la même vente envoyée 5 fois au même instant, une seule préparée', async () => {
    const vente = {
      cleEnvoi: randomUUID(),
      plat: 'Porc au caramel',
      dateVente: '2027-01-08',
      dateLimite: '2027-01-06T20:00:00-10:00',
      parts: 20,
      livraison: { fraisXpf: 100, offerteDes: 3 },
      formules: [{ nom: 'avec riz', prixXpf: 1000 }],
    }

    const numeros = await Promise.all(Array.from({ length: 5 }, () => preparerVente(base, vente, MIDI)))

    expect(numeros).toEqual(Array(5).fill(numeros[0]))
    const { rows } = await base.query('SELECT id, (SELECT count(*)::int FROM formule) AS formules FROM vente')
    expect(rows).toEqual([{ id: numeros[0], formules: 1 }])
  }, 30_000)

  const MIDI = new Date('2027-01-06T12:00:00-10:00')

  it('R05 : deux ventes ouvertes au même instant, une seule passe', async () => {
    for (let i = 0; i < 2; i++) await creerVente(base, { etat: 'preparee' })

    const resultats = await lancerEnsemble([
      () => ouvrirVente(base, 1, MIDI),
      () => ouvrirVente(base, 2, MIDI),
    ])

    const refus = resultats.filter((resultat) => resultat.status === 'rejected')
    expect(refus).toMatchObject([{ reason: { code: 'VENTE_DEJA_OUVERTE' } }])
    const { rows } = await base.query('SELECT etat FROM vente ORDER BY etat')
    expect(rows).toEqual([{ etat: 'ouverte' }, { etat: 'preparee' }])
  }, 30_000)

  it('R04 : une autre vente ouvre au même instant, le refus parle de la vente commandée', async () => {
    await creerVente(base)

    const { commande } = await base.transaction(async (connexion) => {
      await connexion.query(`UPDATE vente SET etat = 'fermee'`)
      await creerVente(connexion, { restantes: 20 })
      const enCours = Promise.allSettled([commander()])
      await expect.poll(compterEnAttente, { timeout: 20_000 }).toBe(1)
      return { commande: enCours }
    })

    expect(await commande).toMatchObject([
      { reason: { code: 'COMMANDES_FERMEES', message: 'Cette vente vient de fermer.' } },
    ])
    expect((await base.query('SELECT id FROM commande')).rows).toEqual([])
  }, 30_000)

  it('R04 : 10 commandes pendant que la vente ferme, toutes acceptées avant ou refusées après', async () => {
    await creerVente(base, { restantes: 20 })

    // Sans bloquer la vente : la fermeture arrive au milieu des commandes.
    const commandes = Array.from({ length: 10 }, () => commander())
    const fermeture = fermerVente(base, 1, MIDI)
    const resultats = await Promise.allSettled([...commandes, fermeture])

    expect(resultats.pop()!.status).toBe('fulfilled')
    const refus = resultats.filter((resultat) => resultat.status === 'rejected')
    for (const { reason } of refus) expect(reason).toMatchObject({ code: 'AUCUNE_VENTE' })
    const { rows } = await base.query(
      `SELECT etat, parts_restantes AS restantes,
              (SELECT count(*)::int FROM commande) AS enregistrees FROM vente`,
    )
    const acceptees = 10 - refus.length
    expect(rows).toEqual([{ etat: 'fermee', restantes: 20 - acceptees, enregistrees: acceptees }])
  }, 30_000)
})
