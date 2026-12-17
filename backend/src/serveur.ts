import { serve } from '@hono/node-server'
import { creerApp } from './app.ts'

const port = Number(process.env.PORT ?? 3000)

serve({ fetch: creerApp().fetch, port }, (adresse) => {
  console.log(`API Chaze : http://localhost:${adresse.port}/api/sante`)
})
