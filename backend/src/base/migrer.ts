import { createHash } from 'node:crypto'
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
    empreinte text NOT NULL,
    appliquee_le timestamptz NOT NULL DEFAULT now()
  )`)
  const { rows } = await base.query<{ nom: string; empreinte: string }>(
    'SELECT nom, empreinte FROM migration',
  )
  const dejaFaites = new Map(rows.map((ligne) => [ligne.nom, ligne.empreinte]))

  const fichiers = (await readdir(dossier))
    .filter((nom) => nom.endsWith('.sql'))
    .sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10))
  const appliquees: string[] = []

  for (const nom of fichiers) {
    const sql = await readFile(join(dossier, nom), 'utf8')
    const empreinte = createHash('sha256').update(sql).digest('hex')

    if (dejaFaites.has(nom)) {
      if (dejaFaites.get(nom) !== empreinte) {
        throw new Error(`${nom} a changé depuis son application. Ajoutez un nouveau fichier.`)
      }
      continue
    }
    // Le fichier et sa trace réussissent ensemble, ou rien n'est gardé.
    await base.transaction(async (transaction) => {
      await transaction.exec(sql)
      await transaction.query('INSERT INTO migration (nom, empreinte) VALUES ($1, $2)', [
        nom,
        empreinte,
      ])
    })
    appliquees.push(nom)
  }
  return appliquees
}
