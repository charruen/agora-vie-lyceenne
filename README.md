# Agora — Vie lycéenne (lycée Jean Perrin, Marseille)
Consultations anonymes d'élèves, administrées par le CVL et la MDLE (Maison des Lycéens et des Étudiants).

## Mise en ligne (gratuit)
1. Dépôt GitHub avec ces fichiers → vercel.com → « Add New → Project » → Deploy.
2. Onglet **Storage** du projet Vercel → ajouter **Neon (Postgres)** (gratuit). `DATABASE_URL` est ajoutée seule.
3. **Settings → Environment Variables** :
   - `SECRET` : longue phrase aléatoire · `SCHOOL_CODE` (facultatif : sans elle, l'inscription est ouverte) : code donné aux élèves · `ADMIN_EMAILS` : ton email
   - facultatif : `CURSUS` (ex. `Cursus A,Cursus B`), `CLASSES` (liste séparée par des virgules), `THRESHOLD` (10 par défaut), `SCHOOL_NAME`
   - N'invente pas les cursus/classes : mets les vrais, confirmés par le lycée.
4. **Deployments → Redeploy**.
   - Les rôles (`cvl`, `mdle`, `admin`) s'attribuent **uniquement depuis `admin.html`**.
   - Sur une base neuve, crée d'abord ton compte puis passe-le administrateur via SQL dans Neon :
     `update ag_users set role='admin' where email='ton@email';`

## Comment contrôler
1. Tests (comptes fictifs) : voir la liste dans la réponse de Claude.
2. Anonymat — dans Neon, onglet **SQL Editor** :
   - `select * from ag_ballots limit 20;` → aucune colonne compte, email ni date.
   - `select * from ag_participations;` → aucune colonne réponse.
3. Mots de passe : `select email, hash from ag_users;` → des « sel:empreinte » illisibles, jamais le mot de passe.
4. Code : tout est dans `api/app.js` (serveur) et `public/index.html` (interface), ~250 lignes lisibles.
