import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Annulation } from './Annulation.tsx'
import { lireCommande, type CommandeVue, type LectureCommande } from './api.ts'
import { Cadre } from './Cadre.tsx'
import { aPayer, prix } from './format.ts'
import { NOMS_REMISE } from './panier.ts'
import { Recu } from './Recu.tsx'

const ETATS: Record<CommandeVue['etat'], string> = {
  enregistree: 'Votre commande est enregistrée.',
  prete: 'Votre commande est prête.',
  remise: 'Votre commande vous a été remise.',
  annulee: 'Commande annulée : vos parts sont rendues, vous n’avez rien à payer.',
}

/** R11 : le retrait est gratuit, une livraison donne ses frais enregistrés (R18). */
function remiseDe({ remise, fraisLivraisonXpf }: CommandeVue) {
  if (remise === 'maroe') return NOMS_REMISE.maroe
  return `${NOMS_REMISE[remise]}, ${fraisLivraisonXpf > 0 ? prix(fraisLivraisonXpf) : 'offerte'}`
}

/** Le client paie au retrait ou à la livraison : une commande remise ou annulée n'est plus à payer. */
function libelleTotal({ etat, remise }: CommandeVue) {
  if (etat === 'remise' || etat === 'annulee') return 'Total'
  return aPayer(remise)
}

/** La page du lien que le client garde : sa commande, sans ses données personnelles (R14). */
export function PageCommande({ jeton }: { jeton: string }) {
  // null tant que la réponse n'est pas arrivée.
  const [lecture, setLecture] = useState<LectureCommande | null>(null)
  const [essai, setEssai] = useState(0)
  const titre = useRef<HTMLHeadingElement>(null)
  const aAnnoncer = useRef(false)

  useEffect(() => {
    // Une réponse arrivée après le départ de la page est ignorée.
    let affichee = true
    void lireCommande(jeton).then((resultat) => {
      if (affichee) setLecture(resultat)
    })
    return () => {
      affichee = false
    }
  }, [jeton, essai])

  // Après « Réessayer » ou une annulation, le titre reçoit le focus : un lecteur
  // d'écran l'annonce. Au premier chargement, le focus ne bouge pas.
  useLayoutEffect(() => {
    if (!lecture || !aAnnoncer.current) return
    aAnnoncer.current = false
    titre.current?.focus()
  }, [lecture])

  function reessayer() {
    aAnnoncer.current = true
    setLecture(null)
    setEssai((n) => n + 1)
  }

  function annulee(commande: CommandeVue) {
    aAnnoncer.current = true
    setLecture({ etat: 'commande', commande })
  }

  /** Sans réseau, la commande déjà affichée reste à l'écran. */
  async function relire() {
    const resultat = await lireCommande(jeton)
    if (resultat.etat === 'commande') setLecture(resultat)
  }

  if (!lecture) {
    return (
      <Cadre occupe>
        <div className="texte">
          <p role="status" className="attente">
            Chargement de votre commande…
          </p>
        </div>
      </Cadre>
    )
  }
  if (lecture.etat === 'inconnue') {
    return (
      <Cadre>
        <div className="texte">
          <h1 ref={titre} tabIndex={-1} className="titre">Commande introuvable</h1>
          <p>Vérifiez le lien : il est peut-être incomplet.</p>
        </div>
      </Cadre>
    )
  }
  if (lecture.etat === 'erreur') {
    return (
      <Cadre>
        <div className="texte">
          <h1 ref={titre} tabIndex={-1} className="titre">La commande n’a pas pu être chargée</h1>
          <p>Vérifiez votre connexion, puis réessayez.</p>
          <button type="button" className="bouton" onClick={reessayer}>
            Réessayer
          </button>
        </div>
      </Cadre>
    )
  }

  const { commande } = lecture
  return (
    <Cadre>
      <div className="texte avec-panneau">
        <h1 ref={titre} tabIndex={-1} className="titre">{commande.vente.plat}</h1>
        <p role="status">{ETATS[commande.etat]}</p>
      </div>
      <Recu
        dateVente={commande.vente.dateVente}
        parts={commande.lignes.map(({ quantite, nom }) => `${quantite} ${nom}`).join(', ')}
        remise={remiseDe(commande)}
        libelleTotal={libelleTotal(commande)}
        totalXpf={commande.totalXpf}
      >
        <Annulation commande={commande} annulee={annulee} relire={() => void relire()} />
      </Recu>
    </Cadre>
  )
}
