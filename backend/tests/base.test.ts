import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { migrer } from '../src/base/migrer.ts'

let base: PGlite

beforeAll(async () => {
  base = new PGlite()
  await migrer(base)
}, 30_000)

afterAll(async () => {
  await base.close()
})

async function creerVente(valeurs: { plat?: string | null; date?: string | null; parts?: number } = {}) {
  const { plat = 'Porc au caramel', date = '2027-01-08', parts = 20 } = valeurs
  const { rows } = await base.query<{ id: number }>(
    `INSERT INTO vente (plat, date_vente, date_limite, parts_total, parts_restantes)
     VALUES ($1, $2, '2027-01-07 18:00-10', $3, $3) RETURNING id`,
    [plat, date, parts],
  )
  return rows[0]!.id
}

function creerFormule(venteId: number | null, prix: number) {
  return base.query('INSERT INTO formule (vente_id, nom, prix_xpf) VALUES ($1, $2, $3)', [
    venteId,
    `formule à ${prix}`,
    prix,
  ])
}

describe('Les migrations', () => {
  it('créent toutes les tables dans une base vide', async () => {
    const { rows } = await base.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' ORDER BY table_name`,
    )

    expect(rows.map((ligne) => ligne.table_name)).toEqual([
      'commande',
      'formule',
      'ligne',
      'migration',
      'vente',
    ])
  })

  it("ne changent et n'effacent rien quand elles sont relancées", async () => {
    const id = await creerVente({ plat: 'Poulet citron' })

    expect(await migrer(base)).toEqual([])

    const { rows } = await base.query('SELECT plat FROM vente WHERE id = $1', [id])
    expect(rows).toEqual([{ plat: 'Poulet citron' }])
  })

  it("n'enregistrent rien d'un fichier qui échoue en route", async () => {
    const dossier = await mkdtemp(join(tmpdir(), 'chaze-'))
    await writeFile(join(dossier, '900_fautive.sql'), 'CREATE TABLE essai (id integer); ERREUR;')

    await expect(migrer(base, dossier)).rejects.toThrow()

    const { rows } = await base.query(
      `SELECT to_regclass('essai') AS essai,
              (SELECT count(*)::int FROM migration WHERE nom = '900_fautive.sql') AS notees`,
    )
    expect(rows).toEqual([{ essai: null, notees: 0 }])
    await rm(dossier, { recursive: true })
  })
})

describe('La base refuse', () => {
  it('R01 : une vente sans plat ou sans date', async () => {
    await expect(creerVente({ plat: null })).rejects.toThrow(/plat/)
    await expect(creerVente({ plat: '  ' })).rejects.toThrow(/plat/)
    await expect(creerVente({ date: null })).rejects.toThrow(/date_vente/)
  })

  it('R02 : une vente de 0 part, mais accepte 1 part', async () => {
    await expect(creerVente({ parts: 0 })).rejects.toThrow(/parts_total/)
    await expect(creerVente({ parts: 1 })).resolves.toBeGreaterThan(0)
  })

  it('R03 : une formule sans vente', async () => {
    await expect(creerFormule(null, 1000)).rejects.toThrow(/vente_id/)
    await expect(creerFormule(999_999, 1000)).rejects.toThrow(/vente_id/)
  })

  it('R08 : un nombre de parts restantes négatif', async () => {
    const id = await creerVente({ parts: 1 })

    await expect(
      base.query('UPDATE vente SET parts_restantes = parts_restantes - 2 WHERE id = $1', [id]),
    ).rejects.toThrow(/parts_restantes/)
  })

  it('R10 : un prix nul ou négatif, mais accepte 1 F', async () => {
    const id = await creerVente()

    await expect(creerFormule(id, 0)).rejects.toThrow(/prix_xpf/)
    await expect(creerFormule(id, -1000)).rejects.toThrow(/prix_xpf/)
    await expect(creerFormule(id, 1)).resolves.toBeDefined()
  })
})
