import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { BaseOccupee, prendreVerrou } from './verrou.ts'

const DOSSIER = fileURLToPath(new URL('../../../donnees', import.meta.url))

/**
 * Ouvre la base de développement. Elle vit dans donnees/, que Git ignore.
 * Elle n'accepte qu'un programme à la fois : deux à la fois peuvent l'abîmer.
 * Le fichier donnees.verrou le garantit, jusqu'à l'arrêt du programme.
 */
export function ouvrirBaseLocale() {
  try {
    process.once('exit', prendreVerrou(`${DOSSIER}.verrou`))
  } catch (erreur) {
    if (!(erreur instanceof BaseOccupee)) throw erreur
    console.error(`${erreur.message} Arrêtez npm run dev (Ctrl + C), puis relancez.`)
    process.exit(1)
  }
  return new PGlite(DOSSIER)
}
