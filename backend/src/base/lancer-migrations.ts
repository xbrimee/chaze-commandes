import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { migrer } from './migrer.ts'

// La base de développement vit dans donnees/, que Git ignore.
const base = new PGlite(fileURLToPath(new URL('../../../donnees', import.meta.url)))

try {
  const appliquees = await migrer(base)
  console.log(appliquees.length > 0 ? `Appliqué : ${appliquees.join(', ')}` : 'La base est à jour.')
} finally {
  await base.close()
}
