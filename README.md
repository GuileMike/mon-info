Mon Info 🇫🇷

Comparateur de couverture médiatique française. Mon Info agrège des flux RSS, regroupe les articles par sujet et met en évidence les divergences de traitement entre médias.

Fonctionnalités





Catalogue RSS de 14 médias français, dont 11 actifs par défaut : presse nationale, TV et presse spécialisée.



Regroupement par sujet avec vecteurs de fréquences de mots et similarité cosinus, sans service externe.



Titre représentatif choisi parmi les articles du groupe selon sa proximité avec les autres.



Classification en 7 catégories : Actualité, Politique, International, Société, Tech, Science et Sport.



Badge ⚡ désaccord de couverture lorsqu'un média de gauche et un média de droite ou centre-droite traitent le même sujet.



Sources activables avec persistance locale dans data/medias-actifs.json. Figaro, Challenges et CNEWS sont conservés dans le catalogue mais désactivés par défaut.



Fraîcheur relative, dates inconnues signalées et pastilles avec sigles pour ne pas dépendre uniquement des couleurs.

Architecture

flowchart LR
    A["11 flux actifs par défaut"] --> B["Backend Express"]
    B --> C["Fréquences de mots et cosinus"]
    C --> D["Sujets et catégories"]
    D --> E["Cache mutualisé 10 min"]
    E --> F["Frontend React et Vite"]
    F -->|"Toggle et persistance"| B







Dossier ou fichier



Rôle





backend/server.ts



Flux RSS, clustering, classification, cache et API Express





frontend/src/App.jsx



Fil, onglets, sources et rafraîchissement





frontend/src/main.jsx



Point d'entrée React





frontend/vite.config.js



Configuration Vite





tsconfig.json



Vérification TypeScript du backend





data/medias-actifs.json



État local des sources, généré automatiquement

Sources désactivées par défaut

Figaro, Challenges et CNEWS restent visibles dans l'écran Sources et peuvent être activés à tout moment avec leur bouton ON/OFF. Ils ne sont simplement pas interrogés tant qu'ils sont désactivés.

Sur une installation existante, l'état enregistré dans data/medias-actifs.json est prioritaire sur la valeur par défaut du code. Si l'une de ces trois sources y est déjà enregistrée comme active, utilisez son bouton OFF dans l'écran Sources pour appliquer et conserver le nouveau choix.

Installation locale

Prérequis : Node.js 18 ou supérieur.

Backend

npm install
npm run typecheck
npm start

Le serveur écoute sur http://localhost:3000. La variable PORT est prise en compte si elle est définie.

Frontend

cd frontend
npm install
npm run dev

L'application Vite est disponible sur http://localhost:5173.

Pour utiliser le backend local, copiez frontend/.env.example vers frontend/.env.local :

cp frontend/.env.example frontend/.env.local

Son contenu est :

VITE_API_URL=http://localhost:3000

Sans cette variable, le frontend utilise le backend Render de production.

API







Endpoint



Méthode



Description





/api/sujets



GET



Sujets regroupés, avec cache de 10 minutes





/api/sujets?force=1



GET



Force un recalcul, mutualisé si un calcul est déjà en cours





/api/medias



GET



Catalogue des médias et état actif





/api/medias/:id/toggle



POST



Active ou désactive un média, sauvegarde et invalide le cache





/api/sante



GET



État simple du serveur et date du cache

Exemple d'objet Sujet :

{
  "id": "a1b2c3d4e5",
  "titre": "Titre de l'article le plus représentatif",
  "categorie": "Politique",
  "desaccord": true,
  "articles": [
    {
      "id": "9f8e7d6c5b4a",
      "mediaId": "lemonde",
      "titre": "Titre de l'article",
      "lien": "https://example.org/article",
      "date": "2026-12-30T09:12:00.000Z",
      "visuel": "https://example.org/image.jpg",
      "resume": "Résumé facultatif"
    }
  ]
}

date peut valoir null si le flux ne fournit pas de date valide. visuel et resume sont facultatifs.

Paramètres principaux







Paramètre



Valeur



Effet





SEUIL_SUJET



0.30



Similarité minimale pour regrouper deux articles





MEDIAS



14 entrées



Catalogue des sources et URLs RSS





STOPWORDS



Liste française



Mots ignorés pendant le clustering





classifier()



Règles et regex



Catégorie selon le média et le titre





DUREE_CACHE



10 minutes



Validité du cache des sujets

Le clustering compare chaque article à tous les articles des sujets existants. Les vecteurs sont pré-calculés, mais la recherche reste quadratique dans le pire cas. Ce choix privilégie la qualité des groupes pour le volume actuel.

Déploiement sur Render

Backend de production : https://mon-info-1.onrender.com

Backend





Build : npm install && npm run typecheck



Start : npm start



Le serveur utilise automatiquement la variable PORT fournie par Render.



L'auto-déploiement peut être déclenché par chaque push sur main.

Frontend





Build : cd frontend && npm install && npm run build



Répertoire publié : frontend/dist



Sans variable VITE_API_URL, le build utilise l'URL Render indiquée dans App.jsx.



Persistance : le disque du niveau gratuit de Render est éphémère. L'état des sources peut survivre à un redémarrage du processus, mais il est perdu lors d'un nouveau déploiement ou d'un remplacement de l'instance. Une base ou un disque persistant est nécessaire pour une conservation durable.



Sécurité : l'endpoint de toggle n'est pas authentifié. Si le service est public, ajoutez une protection côté serveur avant de partager largement l'URL. Un secret intégré au JavaScript frontend serait visible par tous et ne suffirait pas.

Feuille de route





Persistance des sources dans une base ou sur un disque persistant.



Protection de l'endpoint de modification des sources.



Affichage facultatif des résumés, déjà présents dans l'API.



Regroupement assisté par LLM, avec le clustering local comme solution de repli.



Ajout de nouvelles sources après validation de leurs flux RSS.

Licence

Projet personnel, réutilisable pour vos propres agrégateurs.
