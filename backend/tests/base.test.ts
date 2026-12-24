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
     VALUES ($1, $2, '2027-01-06 20:00-10', $3, $3) RETURNING id`,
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
      'session_gestion',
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

  it("suivent l'ordre des numéros, et refusent un fichier modifié après coup", async () => {
    const dossier = await mkdtemp(join(tmpdir(), 'chaze-'))
    const baseVide = new PGlite()
    await writeFile(join(dossier, '10_colonne.sql'), 'ALTER TABLE essai ADD COLUMN nom text;')
    await writeFile(join(dossier, '2_table.sql'), 'CREATE TABLE essai (id integer);')

    expect(await migrer(baseVide, dossier)).toEqual(['2_table.sql', '10_colonne.sql'])

    await writeFile(join(dossier, '2_table.sql'), 'CREATE TABLE essai (id bigint);')
    await expect(migrer(baseVide, dossier)).rejects.toThrow(/2_table\.sql a changé/)
    await baseVide.close()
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

  it("R03 : une ligne de commande avec la formule d'une autre vente", async () => {
    const vente = await creerVente()
    const autreVente = await creerVente()
    await creerFormule(vente, 1000)
    await creerFormule(autreVente, 1300)
    await base.query(
      `INSERT INTO commande (vente_id, cle_envoi, remise, total_xpf, creee_le)
       VALUES ($1, gen_random_uuid(), 'maroe', 1000, '2027-01-06 12:00-10')`,
      [vente],
    )
    const ajouterLigne = (formuleDe: number) =>
      base.query(
        `INSERT INTO ligne (commande_id, formule_id, vente_id, quantite, prix_unitaire_xpf)
         SELECT c.id, f.id, c.vente_id, 1, f.prix_xpf FROM commande c, formule f
         WHERE c.vente_id = $1 AND f.vente_id = $2`,
        [vente, formuleDe],
      )

    await expect(ajouterLigne(autreVente)).rejects.toThrow(/formule/)
    await expect(ajouterLigne(vente)).resolves.toMatchObject({ affectedRows: 1 })
  })

  it('R05 : une deuxième vente ouverte, mais accepte de rouvrir après une fermeture', async () => {
    const premiere = await creerVente()
    const deuxieme = await creerVente()
    const changerEtat = (id: number, etat: string) =>
      base.query('UPDATE vente SET etat = $2 WHERE id = $1', [id, etat])
    await changerEtat(premiere, 'ouverte')

    await expect(changerEtat(deuxieme, 'ouverte')).rejects.toThrow(/vente_une_seule_ouverte/)

    await changerEtat(premiere, 'fermee')
    await expect(changerEtat(deuxieme, 'ouverte')).resolves.toMatchObject({ affectedRows: 1 })
    await changerEtat(deuxieme, 'fermee')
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

  it('R10 : des frais de livraison négatifs, mais accepte une livraison gratuite', async () => {
    const id = await creerVente()
    const changerFrais = (frais: number) =>
      base.query('UPDATE vente SET frais_livraison_xpf = $2 WHERE id = $1', [id, frais])

    await expect(changerFrais(-100)).rejects.toThrow(/frais_livraison_xpf/)
    await expect(changerFrais(0)).resolves.toMatchObject({ affectedRows: 1 })
  })

  it("R11 : une livraison offerte dès 0 part, mais accepte qu'elle ne soit jamais offerte", async () => {
    const id = await creerVente()
    const changerSeuil = (parts: number | null) =>
      base.query('UPDATE vente SET livraison_offerte_des = $2 WHERE id = $1', [id, parts])

    await expect(changerSeuil(0)).rejects.toThrow(/livraison_offerte_des/)
    await expect(changerSeuil(1)).resolves.toMatchObject({ affectedRows: 1 })
    await expect(changerSeuil(null)).resolves.toMatchObject({ affectedRows: 1 })
  })

  it('R11 : des frais de livraison sur un retrait à Maroe', async () => {
    const vente = await creerVente()
    const commander = (remise: string, lieu: string | null, frais: number) =>
      base.query(
        `INSERT INTO commande
           (vente_id, cle_envoi, remise, lieu_depose, frais_livraison_xpf, total_xpf, creee_le)
         VALUES ($1, gen_random_uuid(), $2, $3, $4, 1100, '2027-01-06 12:00-10')`,
        [vente, remise, lieu, frais],
      )

    await expect(commander('maroe', null, 100)).rejects.toThrow(/retrait_gratuit/)
    await expect(commander('fare', 'Devant le magasin', -100)).rejects.toThrow(/frais_livraison_xpf/)
    await expect(commander('fare', 'Devant le magasin', 100)).resolves.toMatchObject({
      affectedRows: 1,
    })
  })
})
