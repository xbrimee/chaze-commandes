import { serve } from '@hono/node-server'
import { creerApp } from './app.ts'
import { migrer } from './base/migrer.ts'
import { ouvrirBaseLocale } from './base/ouvrir-base-locale.ts'
import { lireEmpreinte } from './configuration.ts'

const port = Number(process.env.PORT ?? 3000)
const empreinteMotDePasse = lireEmpreinte(process.env.GESTION_EMPREINTE)
const base = await ouvrirBaseLocale()
await migrer(base)

serve({ fetch: creerApp({ base, empreinteMotDePasse }).fetch, port }, (adresse) => {
  console.log(`API Chaze : http://localhost:${adresse.port}/api/sante`)
  if (!empreinteMotDePasse) {
    console.log('Gestion fermée : `npm run mot-de-passe` lui donne un mot de passe.')
  }
})
