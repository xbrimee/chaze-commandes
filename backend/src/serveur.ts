import { serve } from '@hono/node-server'
import { creerApp } from './app.ts'
import { migrer } from './base/migrer.ts'
import { ouvrirBaseLocale } from './base/ouvrir-base-locale.ts'

const port = Number(process.env.PORT ?? 3000)
const base = await ouvrirBaseLocale()
await migrer(base)

serve({ fetch: creerApp({ base }).fetch, port }, (adresse) => {
  console.log(`API Chaze : http://localhost:${adresse.port}/api/sante`)
})
