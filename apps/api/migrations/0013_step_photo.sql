-- Photo d'une étape : identifiant (UUID) de l'image rangée dans R2 sous
-- trips/<voyage>/steps/<étape>/<identifiant> ; NULL : pas de photo. Un nouvel identifiant à chaque
-- envoi rend l'URL de l'image immuable (cache du navigateur).
ALTER TABLE steps ADD COLUMN photo_id TEXT;
