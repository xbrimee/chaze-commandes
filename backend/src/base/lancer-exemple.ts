import { apiEnMarche } from './api-en-marche.ts'
import { creerVenteExemple } from './exemple.ts'
import { migrer } from './migrer.ts'
import { ouvrirBaseLocale } from './ouvrir-base-locale.ts'

// La base de développement n'accepte qu'un programme à la fois : deux à la fois
// peuvent l'abîmer. Si l'API répond, on s'arrête avant de l'ouvrir.
if (await apiEnMarche(Number(process.env.PORT ?? 3000))) {
  console.error("L'API tourne encore : arrêtez npm run dev (Ctrl + C), puis relancez npm run exemple.")
  process.exit(1)
}

const base = ouvrirBaseLocale()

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
