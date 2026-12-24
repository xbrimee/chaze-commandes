import { randomUUID } from 'node:crypto'
import { inspect } from 'node:util'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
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

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  await base.close()
})

function envoyerTexte(body: string, heure = '2027-01-06T12:00:00-10:00') {
  return creerApp({ base, maintenant: () => new Date(heure) }).request('/api/commandes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  })
}

function envoyer(valeurs: Record<string, unknown> = {}, heure?: string) {
  const demande = {
    cleEnvoi: randomUUID(),
    nomClient: 'Client Exemple',
    telephone: '87000000',
    remise: 'maroe',
    lignes: [{ formuleId: 1, quantite: 2 }],
    ...valeurs,
  }
  return envoyerTexte(JSON.stringify(demande), heure)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

async function lireCommandes() {
  const { rows } = await base.query(
    'SELECT nom_client, telephone, remise, lieu_depose, total_xpf FROM commande',
  )
  return rows
}

describe('POST /api/commandes', () => {
  it('R09 : enregistre la commande et ignore les prix et les frais du navigateur', async () => {
    await creerVente(base)

    const reponse = await envoyer({
      nomClient: '  Client Exemple ',
      remise: 'fare',
      lieuDepose: ' Devant le magasin ',
      lignes: [{ formuleId: 1, quantite: 2, prixUnitaireXpf: 1 }],
      fraisLivraisonXpf: 0,
      totalXpf: 1,
    })

    expect(reponse.status).toBe(201)
    expect(await reponse.json()).toEqual({
      jeton: expect.stringMatching(UUID),
      lignes: [{ formuleId: 1, quantite: 2, prixUnitaireXpf: 1000 }],
      fraisLivraisonXpf: 100,
      totalXpf: 2100,
    })
    expect(await lireCommandes()).toEqual([
      {
        nom_client: 'Client Exemple',
        telephone: '87000000',
        remise: 'fare',
        lieu_depose: 'Devant le magasin',
        total_xpf: 2100,
      },
    ])
  })

  it('R17 : répond la même chose au même envoi reçu deux fois', async () => {
    await creerVente(base)
    const cleEnvoi = randomUUID()

    const premiere = await envoyer({ cleEnvoi })
    const deuxieme = await envoyer({ cleEnvoi })

    expect(deuxieme.status).toBe(premiere.status)
    expect(await deuxieme.json()).toEqual(await premiere.json())
    expect(await lireCommandes()).toHaveLength(1)
  })

  it.each(['88 12 34 56', '89.12.34.56', '+689 87 12 34 56', '0068987123456'])(
    'R13 : accepte le téléphone %s et ne garde que ses 8 chiffres',
    async (telephone) => {
      await creerVente(base)

      expect((await envoyer({ telephone })).status).toBe(201)

      const [commande] = await lireCommandes()
      expect(commande).toMatchObject({ telephone: expect.stringMatching(/^8[789]\d{6}$/) })
    },
  )

  it.each([
    ['R13 : un nom vide', { nomClient: '  ' }, 'Indiquez votre nom.'],
    ['R13 : un nom absent', { nomClient: undefined }, 'Indiquez votre nom.'],
    ['R13 : un numéro fixe', { telephone: '40123456' }, /87, 88 ou 89/],
    ['R13 : un numéro trop court', { telephone: '8712345' }, /87, 88 ou 89/],
    ['R13 : un numéro trop long', { telephone: '871234567' }, /87, 88 ou 89/],
    ['R11 : un autre lieu de remise', { remise: 'papeete' }, 'Choisissez le retrait ou la livraison.'],
    ['R11 : une livraison sans lieu', { remise: 'parea' }, 'Précisez où déposer votre commande.'],
    ['R06 : une quantité à virgule', { lignes: [{ formuleId: 1, quantite: 1.5 }] }, /nombre entier/],
    ["une clé d'envoi invalide", { cleEnvoi: 'abc' }, 'La demande est incomplète.'],
  ])('refuse %s avec un 400', async (_nom, valeurs, message) => {
    await creerVente(base)

    const reponse = await envoyer(valeurs)

    expect(reponse.status).toBe(400)
    expect(await reponse.json()).toMatchObject({ message: expect.stringMatching(message) })
    expect(await lireCommandes()).toEqual([])
  })

  it.each(['', '{', 'null', '[]'])('refuse le corps « %s » avec un 400', async (corps) => {
    const reponse = await envoyerTexte(corps)

    expect(reponse.status).toBe(400)
    expect(await reponse.json()).toMatchObject({ code: 'DEMANDE_INVALIDE' })
  })

  it('R11 : oublie le lieu de dépose pour un retrait', async () => {
    await creerVente(base)

    expect((await envoyer({ lieuDepose: 'Fitii' })).status).toBe(201)

    expect(await lireCommandes()).toMatchObject([{ remise: 'maroe', lieu_depose: null }])
  })

  it('répond 404 sans vente ouverte, 409 après la limite ou sans assez de parts', async () => {
    expect((await envoyer()).status).toBe(404)
    await creerVente(base, { restantes: 1 })

    const tropTard = await envoyer({}, '2027-01-06T20:00:00-10:00')
    const tropDeParts = await envoyer()

    expect(tropTard.status).toBe(409)
    expect(await tropTard.json()).toMatchObject({ code: 'COMMANDES_FERMEES' })
    expect(tropDeParts.status).toBe(409)
    expect(await tropDeParts.json()).toEqual({
      code: 'PARTS_INSUFFISANTES',
      message: "Il ne reste qu'une part.",
    })
  })

  it("R14 : n'écrit pas les données du client dans le journal si la base échoue", async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    await creerVente(base)
    await base.exec('ALTER TABLE commande ADD CONSTRAINT panne CHECK (total_xpf < 0)')

    const reponse = await envoyer()
    await base.exec('ALTER TABLE commande DROP CONSTRAINT panne')

    expect(reponse.status).toBe(500)
    expect(journal).toHaveBeenCalledOnce()
    expect(inspect(journal.mock.calls, { depth: null })).not.toMatch(/Client Exemple|87000000/)
  })
})

describe('GET /api/commandes/:jeton', () => {
  const revoir = (jeton: string, heure = '2027-01-06T12:00:00-10:00') =>
    creerApp({ base, maintenant: () => new Date(heure) }).request(`/api/commandes/${jeton}`)

  async function commander(valeurs: Record<string, unknown> = {}) {
    const { jeton } = (await (await envoyer(valeurs)).json()) as { jeton: string }
    return jeton
  }

  it('R14 : montre la commande sans le nom, le téléphone ni l’endroit de dépose', async () => {
    await creerVente(base)
    const cleEnvoi = randomUUID()
    const jeton = await commander({
      cleEnvoi,
      remise: 'fare',
      lieuDepose: 'Devant le magasin',
    })

    const reponse = await revoir(jeton)

    expect(reponse.status).toBe(200)
    // L'état changera, avec l'annulation : le navigateur ne garde pas une ancienne réponse.
    expect(reponse.headers.get('Cache-Control')).toBe('no-store')
    const texte = await reponse.text()
    expect(JSON.parse(texte)).toEqual({
      jeton,
      etat: 'enregistree',
      remise: 'fare',
      lignes: [{ formuleId: 1, nom: 'avec riz', quantite: 2, prixUnitaireXpf: 1000 }],
      fraisLivraisonXpf: 100,
      totalXpf: 2100,
      annulable: true,
      vente: {
        plat: 'Porc au caramel',
        dateVente: '2027-01-08',
        dateLimite: '2027-01-07T06:00:00.000Z',
      },
    })
    expect(texte).not.toMatch(/Client Exemple|87000000|Devant le magasin/)
    // Le lien ne vient pas de la clé : c'est le navigateur qui la choisit.
    expect(jeton).not.toBe(cleEnvoi)
  })

  it('R17 : un jeton par commande, et le même pour un envoi reçu deux fois', async () => {
    await creerVente(base)
    const cleEnvoi = randomUUID()

    const premier = await commander({ cleEnvoi })
    const renvoi = await commander({ cleEnvoi })
    const autre = await commander()

    expect(renvoi).toBe(premier)
    expect(autre).not.toBe(premier)
  })

  it('R18 : garde les prix et les frais, même la vente changée et fermée', async () => {
    await creerVente(base)
    const jeton = await commander({ remise: 'parea', lieuDepose: 'Devant la mairie' })
    await base.exec(`UPDATE formule SET prix_xpf = 1500;
      UPDATE vente SET frais_livraison_xpf = 300, etat = 'fermee'`)

    const commande = await (await revoir(jeton)).json()

    expect(commande).toMatchObject({
      lignes: [{ prixUnitaireXpf: 1000 }],
      fraisLivraisonXpf: 100,
      totalXpf: 2100,
    })
  })

  // La page montre le bouton selon ce champ : il doit dire la même chose que l'annulation.
  it.each([
    ['à 19 h 59', '19:59:59', '', true],
    ['à 20 h 00', '20:00:00', '', false],
    ['d’une vente déjà fermée', '12:00:00', `UPDATE vente SET etat = 'fermee'`, false],
    ['prête', '12:00:00', `UPDATE commande SET etat = 'prete'`, false],
    ['remise', '12:00:00', `UPDATE commande SET etat = 'remise'`, false],
  ])('R19 : dit si une commande %s est annulable', async (_cas, heure, changement, annulable) => {
    await creerVente(base)
    const jeton = await commander()
    await base.exec(changement)
    const instant = `2027-01-06T${heure}-10:00`

    expect(await (await revoir(jeton, instant)).json()).toMatchObject({ annulable })

    const app = creerApp({ base, maintenant: () => new Date(instant) })
    const reponse = await app.request(`/api/commandes/${jeton}/annulation`, { method: 'POST' })
    expect(reponse.status).toBe(annulable ? 200 : 409)
  })

  it.each([randomUUID(), 'abc', encodeURIComponent("' OR 1=1 --")])(
    'répond 404 au jeton inconnu ou mal formé « %s »',
    async (jeton) => {
      await creerVente(base)
      await commander()

      const reponse = await revoir(jeton)

      expect(reponse.status).toBe(404)
      expect(await reponse.json()).toEqual({
        code: 'COMMANDE_INCONNUE',
        message: "Cette commande n'existe pas. Vérifiez le lien.",
      })
    },
  )
})

describe('POST /api/commandes/:jeton/annulation', () => {
  const annuler = (jeton: string, heure = '2027-01-06T12:00:00-10:00') =>
    creerApp({ base, maintenant: () => new Date(heure) }).request(
      `/api/commandes/${jeton}/annulation`,
      { method: 'POST' },
    )

  async function commander() {
    const reponse = await envoyer({ remise: 'fare', lieuDepose: 'Devant le magasin' })
    return ((await reponse.json()) as { jeton: string }).jeton
  }

  it('R12 : annule la commande et la renvoie, sans les données du client (R14)', async () => {
    await creerVente(base)
    const jeton = await commander()

    const reponse = await annuler(jeton)

    expect(reponse.status).toBe(200)
    expect(reponse.headers.get('Cache-Control')).toBe('no-store')
    const texte = await reponse.text()
    expect(JSON.parse(texte)).toMatchObject({
      jeton,
      etat: 'annulee',
      totalXpf: 2100,
      annulable: false,
    })
    expect(texte).not.toMatch(/Client Exemple|87000000|Devant le magasin/)
  })

  it('R19 : répond 409 après la date limite', async () => {
    await creerVente(base)
    const jeton = await commander()

    const reponse = await annuler(jeton, '2027-01-06T20:00:00-10:00')

    expect(reponse.status).toBe(409)
    expect(await reponse.json()).toEqual({
      code: 'ANNULATION_FERMEE',
      message: 'Les commandes sont fermées : celle-ci ne peut plus être annulée.',
    })
  })

  it('répond 409 pour une commande déjà prête', async () => {
    await creerVente(base)
    const jeton = await commander()
    await base.exec(`UPDATE commande SET etat = 'prete'`)

    const reponse = await annuler(jeton)

    expect(reponse.status).toBe(409)
    expect(await reponse.json()).toEqual({
      code: 'ANNULATION_IMPOSSIBLE',
      message: 'Cette commande est déjà prête : elle ne peut plus être annulée.',
    })
  })

  it.each([randomUUID(), 'abc'])(
    'répond 404 au jeton inconnu ou mal formé « %s »',
    async (jeton) => {
      await creerVente(base)
      await commander()

      const reponse = await annuler(jeton)

      expect(reponse.status).toBe(404)
      expect(await reponse.json()).toMatchObject({ code: 'COMMANDE_INCONNUE' })
    },
  )
})
