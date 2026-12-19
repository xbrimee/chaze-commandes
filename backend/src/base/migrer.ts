import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PGlite } from '@electric-sql/pglite'

const DOSSIER = fileURLToPath(new URL('../../migrations', import.meta.url))

/**
 * Applique, dans l'ordre de leur numéro, les fichiers SQL que la base n'a pas
 * encore reçus. Renvoie les noms des fichiers appliqués.
 */
export async function migrer(base: PGlite, dossier = DOSSIER): Promise<string[]> {
  await base.exec(`CREATE TABLE IF NOT EXISTS migration (
    nom text PRIMARY KEY,
    appliquee_le timestamptz NOT NULL DEFAULT now()
  )`)
  const { rows } = await base.query<{ nom: string }>('SELECT nom FROM migration')
  const dejaFaites = new Set(rows.map((ligne) => ligne.nom))

  const fichiers = (await readdir(dossier)).filter((nom) => nom.endsWith('.sql')).sort()
  const aFaire = fichiers.filter((nom) => !dejaFaites.has(nom))

  for (const nom of aFaire) {
    const sql = await readFile(join(dossier, nom), 'utf8')
    // Le fichier et sa trace réussissent ensemble, ou rien n'est gardé.
    await base.transaction(async (transaction) => {
      await transaction.exec(sql)
      await transaction.query('INSERT INTO migration (nom) VALUES ($1)', [nom])
    })
  }
  return aFaire
}
