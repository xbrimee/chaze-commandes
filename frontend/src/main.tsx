import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { estGestion, jetonDeLAdresse } from './adresse.ts'
import { PageCommande } from './PageCommande.tsx'
import { PageGestion } from './PageGestion.tsx'
import { PageVente } from './PageVente.tsx'
import './styles.css'

const racine = document.getElementById('racine')
if (!racine) {
  throw new Error("L'élément #racine manque dans index.html")
}

// /commande/<jeton> ouvre la commande d'un client, /gestion l'espace de Chaze ; toute autre
// adresse, la vente.
function page() {
  if (estGestion(location.pathname)) return <PageGestion />
  const jeton = jetonDeLAdresse(location.pathname)
  return jeton ? <PageCommande jeton={jeton} /> : <PageVente />
}

createRoot(racine).render(<StrictMode>{page()}</StrictMode>)
