import { creerVenteExemple } from './exemple.ts'
import { migrer } from './migrer.ts'
import { ouvrirBaseLocale } from './ouvrir-base-locale.ts'

const base = await ouvrirBaseLocale()

try {
  await migrer(base)
  const { dateVente, dateLimite } = await creerVenteExemple(base, new Date())
  const limite = dateLimite.toLocaleString('fr-FR', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Pacific/Tahiti',
  })
  console.log(`Vente d'exemple ouverte pour le ${dateVente}, commandes jusqu'au ${limite}.`)
} finally {
  await base.close()
}
