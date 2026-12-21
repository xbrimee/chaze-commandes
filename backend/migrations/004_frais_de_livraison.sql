-- Le prix d'une livraison pour cette vente, et le nombre de parts à partir
-- duquel elle est offerte (R11). Sans nombre, elle n'est jamais offerte.
ALTER TABLE vente
  ADD COLUMN frais_livraison_xpf integer NOT NULL DEFAULT 0 CHECK (frais_livraison_xpf >= 0),
  ADD COLUMN livraison_offerte_des integer CHECK (livraison_offerte_des >= 1);

-- Les frais comptés dans la commande, gardés si la vente change ensuite (R18).
ALTER TABLE commande
  ADD COLUMN frais_livraison_xpf integer NOT NULL DEFAULT 0 CHECK (frais_livraison_xpf >= 0),
  ADD CONSTRAINT commande_retrait_gratuit CHECK (remise <> 'maroe' OR frais_livraison_xpf = 0);
