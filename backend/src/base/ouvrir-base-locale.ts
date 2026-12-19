import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

/** Ouvre la base de développement. Elle vit dans donnees/, que Git ignore. */
export function ouvrirBaseLocale() {
  return new PGlite(fileURLToPath(new URL('../../../donnees', import.meta.url)))
}
