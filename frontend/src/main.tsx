import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { jetonDeLAdresse } from './adresse.ts'
import { PageCommande } from './PageCommande.tsx'
import { PageVente } from './PageVente.tsx'
import './styles.css'

const racine = document.getElementById('racine')
if (!racine) {
  throw new Error("L'élément #racine manque dans index.html")
}

// /commande/<jeton> ouvre la commande d'un client ; toute autre adresse, la vente.
const jeton = jetonDeLAdresse(location.pathname)

createRoot(racine).render(
  <StrictMode>{jeton ? <PageCommande jeton={jeton} /> : <PageVente />}</StrictMode>,
)
