import { inspect } from 'node:util'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { creerApp } from '../src/app.ts'
import { migrer } from '../src/base/migrer.ts'
import { empreinteMotDePasse } from '../src/services/mot-de-passe.ts'

const MOT_DE_PASSE = 'k7mp-x4qd-9wtr-h2nb'
const EMPREINTE = empreinteMotDePasse(MOT_DE_PASSE)
const MIDI = '2027-01-06T12:00:00-10:00'

let base: PGlite

beforeAll(async () => {
  base = new PGlite()
  await migrer(base)
}, 30_000)

beforeEach(async () => {
  await base.exec('TRUNCATE session_gestion')
})

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  await base.close()
})

type Contexte = { heure?: string; empreinte?: string }

const app = ({ heure = MIDI, empreinte = EMPREINTE }: Contexte = {}) =>
  creerApp({ base, maintenant: () => new Date(heure), empreinteMotDePasse: empreinte })

const envoyerTexte = (body: string, contexte?: Contexte) =>
  app(contexte).request('/api/gestion/connexion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  })

const connecter = (motDePasse: unknown = MOT_DE_PASSE, contexte?: Contexte) =>
  envoyerTexte(JSON.stringify({ motDePasse }), contexte)

/** Le cookie d'une connexion réussie, tel que le navigateur le renvoie. */
async function ouvrir() {
  const reponse = await connecter()
  return reponse.headers.get('Set-Cookie')!.split(';')[0]!
}

const voirSession = (Cookie: string, contexte?: Contexte) =>
  app(contexte).request('/api/gestion/session', { headers: { Cookie } })

const REFUS = { code: 'CONNEXION_REQUISE', message: 'Connectez-vous pour continuer.' }

describe('POST /api/gestion/connexion', () => {
  it('R14 : ouvre une session de 30 jours, dans un cookie que la page ne peut pas lire', async () => {
    const reponse = await connecter()

    expect(reponse.status).toBe(200)
    expect(reponse.headers.get('Cache-Control')).toBe('no-store')
    expect(await reponse.json()).toEqual({ connecte: true })
    expect(reponse.headers.get('Set-Cookie')).toMatch(
      /^session_gestion=[\w-]{43}; Max-Age=2592000; Path=\/api\/gestion; HttpOnly; Secure; SameSite=Strict$/,
    )
  })

  it('R14 : refuse un mauvais mot de passe, sans donner de cookie', async () => {
    const reponse = await connecter('k7mp-x4qd-9wtr-h2nc')

    expect(reponse.status).toBe(401)
    expect(reponse.headers.get('Set-Cookie')).toBeNull()
    expect(await reponse.json()).toEqual({
      code: 'MOT_DE_PASSE_INCORRECT',
      message: "Ce mot de passe n'est pas le bon.",
    })
  })

  it('R14 : sans mot de passe configuré, refuse tout et dit pourquoi', async () => {
    const reponse = await connecter(MOT_DE_PASSE, { empreinte: '' })

    expect(reponse.status).toBe(403)
    expect(reponse.headers.get('Set-Cookie')).toBeNull()
    expect(await reponse.json()).toEqual({
      code: 'GESTION_FERMEE',
      message: "La gestion n'a pas encore de mot de passe sur le serveur.",
    })
  })

  it.each(['', '{', 'null', '{}', '{"motDePasse":" "}', '{"motDePasse":12}'])(
    'refuse le corps « %s » avec un 400',
    async (corps) => {
      const reponse = await envoyerTexte(corps)

      expect(reponse.status).toBe(400)
      expect(await reponse.json()).toEqual({
        code: 'DEMANDE_INVALIDE',
        message: 'Indiquez le mot de passe.',
      })
    },
  )

  it('R14 : n’écrit ni le mot de passe ni le jeton dans le journal si la base échoue', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    const cookie = await ouvrir()
    await base.exec('ALTER TABLE session_gestion RENAME TO en_panne')

    const reponses = [await connecter(), await voirSession(cookie)]
    await base.exec('ALTER TABLE en_panne RENAME TO session_gestion')

    expect(reponses.map((reponse) => reponse.status)).toEqual([500, 500])
    expect(journal).toHaveBeenCalledTimes(2)
    const ecrit = inspect(journal.mock.calls, { depth: null })
    for (const secret of [MOT_DE_PASSE, EMPREINTE, cookie.split('=')[1]!]) {
      expect(ecrit).not.toContain(secret)
    }
  })
})

describe('Les adresses sous /api/gestion/', () => {
  it('R14 : s’ouvrent avec une session, jusqu’à sa dernière seconde', async () => {
    const cookie = await ouvrir()

    const avant = await voirSession(cookie, { heure: '2027-02-05T11:59:59-10:00' })
    const apres = await voirSession(cookie, { heure: '2027-02-05T12:00:00-10:00' })

    expect(avant.status).toBe(200)
    expect(avant.headers.get('Cache-Control')).toBe('no-store')
    expect(await avant.json()).toEqual({ connecte: true })
    expect(apres.status).toBe(401)
    expect(await apres.json()).toEqual(REFUS)
  })

  it.each(['', 'session_gestion=', 'session_gestion=invente', 'autre=1'])(
    'R14 : refusent le cookie « %s »',
    async (cookie) => {
      const reponse = await voirSession(cookie)

      expect(reponse.status).toBe(401)
      expect(await reponse.json()).toEqual(REFUS)
    },
  )

  it('R14 : sans mot de passe configuré, refusent sans lire la base', async () => {
    const lire = vi.spyOn(base, 'query')

    expect((await voirSession('session_gestion=invente', { empreinte: '' })).status).toBe(401)
    expect(lire).not.toHaveBeenCalled()
  })

  it('R14 : sont protégées d’office, même inconnues ou ajoutées plus tard', async () => {
    const cookie = await ouvrir()
    const complete = app()
    complete.get('/api/gestion/commandes', (c) => c.json(['Client Exemple']))

    for (const [adresse, statut] of [
      ['/api/gestion', 404],
      ['/api/gestion/inconnue', 404],
      ['/api/gestion/commandes', 200],
    ] as const) {
      const sans = await complete.request(adresse)
      expect([adresse, sans.status, await sans.json()]).toEqual([adresse, 401, REFUS])
      const avec = await complete.request(adresse, { headers: { Cookie: cookie } })
      expect([adresse, avec.status]).toEqual([adresse, statut])
    }
  })
})

describe('POST /api/gestion/deconnexion', () => {
  it('R14 : ferme la session sur le serveur et efface le cookie', async () => {
    const cookie = await ouvrir()

    const reponse = await app().request('/api/gestion/deconnexion', {
      method: 'POST',
      headers: { Cookie: cookie },
    })

    expect(reponse.status).toBe(200)
    expect(await reponse.json()).toEqual({ connecte: false })
    expect(reponse.headers.get('Set-Cookie')).toMatch(/^session_gestion=;.*Max-Age=0/)
    // Le même cookie, gardé ailleurs, ne sert plus.
    expect((await voirSession(cookie)).status).toBe(401)
  })
})
