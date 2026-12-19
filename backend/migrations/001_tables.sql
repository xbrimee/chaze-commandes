CREATE TABLE vente (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plat text NOT NULL CHECK (trim(plat) <> ''),
  date_vente date NOT NULL,
  date_limite timestamptz NOT NULL,
  parts_total integer NOT NULL CHECK (parts_total >= 1),
  parts_restantes integer NOT NULL,
  etat text NOT NULL DEFAULT 'preparee' CHECK (etat IN ('preparee', 'ouverte', 'fermee')),
  CONSTRAINT vente_parts_restantes_check CHECK (parts_restantes BETWEEN 0 AND parts_total)
);

CREATE TABLE formule (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vente_id integer NOT NULL REFERENCES vente (id),
  nom text NOT NULL CHECK (trim(nom) <> ''),
  prix_xpf integer NOT NULL CHECK (prix_xpf > 0),
  UNIQUE (vente_id, nom)
);

-- Le nom et le téléphone peuvent être vides : ils sont effacés après la vente (R15).
CREATE TABLE commande (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vente_id integer NOT NULL REFERENCES vente (id),
  cle_envoi uuid NOT NULL UNIQUE,
  nom_client text,
  telephone text,
  remise text NOT NULL CHECK (remise IN ('maroe', 'fare', 'parea')),
  etat text NOT NULL DEFAULT 'enregistree'
    CHECK (etat IN ('enregistree', 'prete', 'remise', 'annulee')),
  total_xpf integer NOT NULL CHECK (total_xpf > 0),
  creee_le timestamptz NOT NULL
);

CREATE TABLE ligne (
  commande_id integer NOT NULL REFERENCES commande (id),
  formule_id integer NOT NULL REFERENCES formule (id),
  quantite integer NOT NULL CHECK (quantite >= 1),
  prix_unitaire_xpf integer NOT NULL CHECK (prix_unitaire_xpf > 0),
  PRIMARY KEY (commande_id, formule_id)
);
