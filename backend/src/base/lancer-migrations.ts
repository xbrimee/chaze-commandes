import { migrer } from './migrer.ts'
import { ouvrirBaseLocale } from './ouvrir-base-locale.ts'

const base = await ouvrirBaseLocale()

try {
  const appliquees = await migrer(base)
  console.log(appliquees.length > 0 ? `Appliqué : ${appliquees.join(', ')}` : 'La base est à jour.')
} finally {
  await base.close()
}
