import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PageVente } from './PageVente.tsx'
import './styles.css'

const racine = document.getElementById('racine')
if (!racine) {
  throw new Error("L'élément #racine manque dans index.html")
}

createRoot(racine).render(
  <StrictMode>
    <PageVente />
  </StrictMode>,
)
