import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { BaseOccupee, prendreVerrou } from './verrou.ts'

/** Le port qui sert de verrou à la base de développement. */
const PORT_VERROU = 39_217

/**
 * Ouvre la base de développement. Elle vit dans donnees/, que Git ignore.
 * Elle n'accepte qu'un programme à la fois : deux à la fois peuvent l'abîmer.
 * Le verrou le garantit jusqu'à l'arrêt du programme.
 */
export async function ouvrirBaseLocale() {
  try {
    await prendreVerrou(PORT_VERROU)
  } catch (erreur) {
    if (!(erreur instanceof BaseOccupee)) throw erreur
    console.error(`${erreur.message} Arrêtez npm run dev (Ctrl + C), puis relancez.`)
    process.exit(1)
  }
  return new PGlite(fileURLToPath(new URL('../../../donnees', import.meta.url)))
}
