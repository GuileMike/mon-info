// ============================================================
// Mon Info : backend d'agrégation de presse (v3.1)
// Node.js + TypeScript. Dépendances : express, cors, rss-parser
//
// Corrections et nouveautés v3.1 :
//   1. Clustering : suppression du test rapide qui pouvait rater
//      des articles similaires à un membre autre que le premier.
//   2. Vecteurs pré-calculés et comparés à tous les articles.
//   3. Titre médoïde puis catégorie recalculée dans le bon ordre.
//   4. Classification forcée pour L'Équipe et Sciences et Avenir.
//   5. GET /api/sujets?force=1 pour forcer le rafraîchissement.
//   6. Recalculs simultanés mutualisés et résultats obsolètes ignorés.
//   7. Articles dupliqués supprimés et dates absentes conservées null.
//   8. Persistance relativement au fichier, port Render pris en charge.
//
// Install : npm install
// Run     : npm start
// Typecheck : npm run typecheck
// API     : GET /api/sujets          : sujets regroupés
//           GET /api/sujets?force=1  : recalcul immédiat
//           GET /api/medias          : catalogue des médias
//           POST /api/medias/:id/toggle : activer ou désactiver
//           GET /api/sante           : état du serveur
// ============================================================

import express from "express";
import cors from "cors";
import Parser from "rss-parser";
import { createHash } from "crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";

// En CommonJS, __dirname est disponible et ne dépend pas du dossier
// depuis lequel la commande npm start a été lancée.
const DATA_DIR = join(__dirname, "..", "data");
const FICHIER_ETAT = join(DATA_DIR, "medias-actifs.json");
const DUREE_CACHE = 10 * 60 * 1000;

// ------------------------------------------------------------
// 1. CATALOGUE DES MÉDIAS
// ------------------------------------------------------------
interface Media {
  id: string;
  nom: string;
  biais: "gauche" | "centre-gauche" | "centre" | "centre-droite" | "droite";
  rss: string;
  actif: boolean;
}

const MEDIAS: Media[] = [
  { id: "lemonde", nom: "Le Monde", biais: "centre-gauche", rss: "https://www.lemonde.fr/rss/une.xml", actif: true },
  { id: "figaro", nom: "Le Figaro", biais: "centre-droite", rss: "https://www.lefigaro.fr/rss/figaro_actualites.xml", actif: false },
  { id: "humanite", nom: "L'Humanité", biais: "gauche", rss: "https://www.humanite.fr/rss", actif: true },
  { id: "leparisien", nom: "Le Parisien", biais: "centre", rss: "https://feeds.leparisien.fr/leparisien/rss", actif: true },
  { id: "ouestfrance", nom: "Ouest-France", biais: "centre", rss: "https://www.ouest-france.fr/rss-en-continu.xml", actif: true },
  { id: "challenges", nom: "Challenges", biais: "centre-droite", rss: "https://www.challenges.fr/rss.xml", actif: false },
  { id: "mediapart", nom: "Mediapart", biais: "gauche", rss: "https://www.mediapart.fr/articles/feed", actif: true },
  { id: "bfmtv", nom: "BFMTV", biais: "centre", rss: "https://www.bfmtv.com/rss/news-24-7/", actif: true },
  { id: "cnews", nom: "CNEWS", biais: "droite", rss: "https://www.cnews.fr/rss.xml", actif: false },
  { id: "franceinfo", nom: "franceinfo", biais: "centre", rss: "https://www.francetvinfo.fr/titres.rss", actif: true },
  { id: "sciencesavenir", nom: "Sciences et Avenir", biais: "centre", rss: "https://www.sciencesetavenir.fr/rss.xml", actif: true },
  { id: "blast", nom: "Blast", biais: "gauche", rss: "https://api.blast-info.fr/rss.xml", actif: true },
  { id: "courrierinter", nom: "Courrier International", biais: "centre-gauche", rss: "https://www.courrierinternational.com/feed/all/rss.xml", actif: true },
  { id: "lequipe", nom: "L'Équipe", biais: "centre", rss: "https://dwh.lequipe.fr/api/edito/rss?path=/", actif: true },
  // Libération, Historia et Acrimed sont retirés : flux fermés,
  // absents ou inaccessibles depuis un serveur.
  // Ajoutez vos sources ici : une ligne = un média.
];

const MEDIA_PAR_ID = new Map<string, Media>(
  MEDIAS.map((m): [string, Media] => [m.id, m])
);

// ------------------------------------------------------------
// 2. PERSISTANCE DE L'ÉTAT ACTIF OU INACTIF
// ------------------------------------------------------------
function chargerEtat(): void {
  try {
    if (!existsSync(FICHIER_ETAT)) return;
    const etat = JSON.parse(readFileSync(FICHIER_ETAT, "utf-8"));
    for (const m of MEDIAS) {
      if (typeof etat[m.id] === "boolean") m.actif = etat[m.id];
    }
    console.log(`État des médias restauré depuis ${FICHIER_ETAT}`);
  } catch (e) {
    console.warn("Impossible de lire l'état des médias. Valeurs par défaut utilisées.", e);
  }
}

function sauverEtat(): void {
  try {
    if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
    const etat: Record<string, boolean> = {};
    for (const m of MEDIAS) etat[m.id] = m.actif;
    writeFileSync(FICHIER_ETAT, JSON.stringify(etat, null, 2));
  } catch (e) {
    console.warn("Impossible de sauvegarder l'état des médias.", e);
  }
}

// ------------------------------------------------------------
// 3. ARTICLES EXTRAITS DES FLUX RSS
// ------------------------------------------------------------
interface Article {
  id: string;
  mediaId: string;
  titre: string;
  lien: string;
  date: Date | null;
  visuel?: string;
  resume?: string;
}

async function chargerFlux(media: Media, parser: Parser): Promise<Article[]> {
  try {
    const flux = await parser.parseURL(media.rss);
    return (flux.items || [])
      .map((item) => ({ item, lien: item.link || "" }))
      .filter(({ lien }) => lien)
      .map(({ item, lien }) => {
        const dateBrute = item.isoDate ? new Date(item.isoDate) : null;
        const date = dateBrute && !Number.isNaN(dateBrute.getTime()) ? dateBrute : null;

        return {
          id: createHash("md5").update(lien).digest("hex").slice(0, 12),
          mediaId: media.id,
          titre: (item.title || "").trim(),
          lien,
          date,
          visuel:
            (item.enclosure as any)?.url ||
            ((item as any)["media:content"]?.$?.url as string) ||
            (item as any)["media:thumbnail"]?.$?.url ||
            undefined,
          resume: item.contentSnippet || item.content?.slice(0, 300),
        };
      });
  } catch (e) {
    console.warn(`Flux en échec : ${media.nom} (${media.rss})`, e);
    return [];
  }
}

// ------------------------------------------------------------
// 4. NORMALISATION ET SIMILARITÉ COSINUS
// ------------------------------------------------------------
const STOPWORDS = new Set([
  "le", "la", "les", "un", "une", "des", "de", "du", "d", "l", "et", "ou",
  "en", "a", "au", "aux", "dans", "sur", "pour", "par", "avec", "sans",
  "que", "qui", "quoi", "dont", "est", "sont", "ont", "ce", "cet",
  "cette", "ces", "son", "sa", "ses", "leur", "leurs", "plus", "moins",
  "se", "apres", "avant", "chez", "vers", "entre", "comme",
  "il", "elle", "ils", "elles", "on", "nous", "vous", "the", "of", "and",
]);

function normaliser(s: string): string[] {
  return s
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((mot) => mot.length > 2 && !STOPWORDS.has(mot));
}

function vecteur(tokens: string[]): Map<string, number> {
  const v = new Map<string, number>();
  for (const t of tokens) v.set(t, (v.get(t) || 0) + 1);
  return v;
}

function similarite(a: Map<string, number>, b: Map<string, number>): number {
  let num = 0;
  let na = 0;
  let nb = 0;
  for (const [, x] of a) na += x * x;
  for (const [t, y] of b) {
    nb += y * y;
    const x = a.get(t);
    if (x) num += x * y;
  }
  return na && nb ? num / Math.sqrt(na * nb) : 0;
}

const SEUIL_SUJET = 0.30;

interface Sujet {
  id: string;
  titre: string;
  categorie: string;
  articles: Article[];
  desaccord: boolean;
}

// ------------------------------------------------------------
// 5. CLASSIFICATION
// ------------------------------------------------------------
function classifier(titre: string, mediaId: string): string {
  // Ces sources ont une ligne éditoriale suffisamment nette pour
  // éviter les classements Société par défaut sur des titres courts.
  if (mediaId === "lequipe") return "Sport";
  if (mediaId === "sciencesavenir") return "Science";

  const t = titre
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  if (/spatial|fusee|ariane|nasa|cnes|astronaute|satellite|planete|\bmars\b|climat|biodiversite|vaccin|virus|cancer|genetiqu|peste|ihu\b|medecin|patient|sante|recherche|histoire|archeo|musee|napoleon/.test(t)) return "Science";
  if (/\bia\b|intelligence artificielle|\bmusk\b|starlink|spacex|tech|numerique|iphone|apple|google|cyber|donnees|telecom|jeux video/.test(t)) return "Tech";
  if (/foot|tennis|rugby|ligue 1|ligue des champions|\bpsg\b|equipe de france|championnat|match|tour de france|jeux olympiques|medaille/.test(t)) return "Sport";
  if (/ukraine|russie|israel|palestin|syrie|iran|chine|japon|coree|afrique|americ|etats-unis|usa|trump|poutine|zelensky|vance|washington|kosovo|taiwan|gaza|liban|merkel|europeenne|\bue\b|bruxelles|colombie|greenland|britannique/.test(t)) return "International";
  if (/election|presidentielle|legislative|municipale|candidat|campagne|sondage|vote|urne|congres|macron|melenchon|bardella|le pen|castets|gouvernement|parlement|assemblee|senat|ministre|ministere|prefet|retraites|\bloi\b|decrete/.test(t)) return "Politique";
  return "Société";
}

// ------------------------------------------------------------
// 6. REGROUPEMENT PAR SUJET
// ------------------------------------------------------------
function timestampArticle(a: Article): number {
  return a.date ? a.date.getTime() : 0;
}

function timestampSujet(s: Sujet): number {
  return s.articles.reduce((max, a) => Math.max(max, timestampArticle(a)), 0);
}

function regrouper(articles: Article[]): Sujet[] {
  const tries = [...articles].sort((x, y) => timestampArticle(y) - timestampArticle(x));
  const sujets: Sujet[] = [];

  // Les vecteurs sont calculés une seule fois. La clé est l'objet Article
  // lui-même, ce qui évite toute collision entre identifiants de médias.
  const vecteurs = new Map<Article, Map<string, number>>();
  for (const a of tries) vecteurs.set(a, vecteur(normaliser(a.titre)));

  for (const art of tries) {
    const vArt = vecteurs.get(art)!;
    let meilleur: { sujet: Sujet; sim: number } | null = null;

    for (const s of sujets) {
      // Comparaison avec TOUS les articles du sujet. Pas de raccourci
      // basé sur le premier article, qui pouvait fragmenter les clusters.
      let sim = 0;
      for (const a of s.articles) {
        sim = Math.max(sim, similarite(vArt, vecteurs.get(a)!));
      }
      if (sim > SEUIL_SUJET && (meilleur === null || sim > meilleur.sim)) {
        meilleur = { sujet: s, sim };
      }
    }

    if (meilleur !== null) {
      meilleur.sujet.articles.push(art);
    } else {
      sujets.push({
        id: createHash("md5").update(`${art.mediaId}:${art.id}`).digest("hex").slice(0, 10),
        titre: art.titre,
        categorie: classifier(art.titre, art.mediaId),
        articles: [art],
        desaccord: false,
      });
    }
  }

  // Le médoïde est choisi avant la catégorie et le caractère « chaud »,
  // afin que ces informations portent sur le titre finalement affiché.
  for (const s of sujets) {
    let representatif = s.articles[0];

    if (s.articles.length > 1) {
      let meilleurScore = -Infinity;
      for (const a of s.articles) {
        const vA = vecteurs.get(a)!;
        let score = 0;
        for (const b of s.articles) {
          if (a === b) continue;
          score += similarite(vA, vecteurs.get(b)!);
        }
        if (score > meilleurScore) {
          meilleurScore = score;
          representatif = a;
        }
      }
    }

    s.titre = representatif.titre;
    s.categorie = classifier(representatif.titre, representatif.mediaId);
  }

  for (const s of sujets) {
    const biais = new Set(s.articles.map((a) => MEDIA_PAR_ID.get(a.mediaId)?.biais));
    s.desaccord = biais.has("gauche") && (biais.has("droite") || biais.has("centre-droite"));

    const chaud = s.articles.length >= 4 || /en direct|urgent|breaking/i.test(s.titre);
    if (chaud) s.categorie = "Actualité";
  }

  return sujets.sort(
    (a, b) => b.articles.length - a.articles.length || timestampSujet(b) - timestampSujet(a)
  );
}

// ------------------------------------------------------------
// 7. CACHE ET RECALCULS MUTUALISÉS
// ------------------------------------------------------------
interface CacheSujets {
  sujets: Sujet[];
  maj: Date;
}

let cache: CacheSujets | null = null;
let generation = 0;
let recalculEnCours: { generation: number; promesse: Promise<CacheSujets> } | null = null;

async function recalculerSujets(generationDemarrage: number): Promise<CacheSujets> {
  const actifs = MEDIAS.filter((m) => m.actif);
  const parser = new Parser({ timeout: 8000 });
  const lots = await Promise.all(actifs.map((m) => chargerFlux(m, parser)));

  // Déduplication par média et identifiant, en conservant le premier article.
  const dedup = new Map<string, Article>();
  for (const a of lots.flat()) {
    const cle = `${a.mediaId}:${a.id}`;
    if (!dedup.has(cle)) dedup.set(cle, a);
  }
  const tous = [...dedup.values()];
  const resultat: CacheSujets = { sujets: regrouper(tous), maj: new Date() };

  // Un toggle survenu pendant le calcul invalide ce résultat.
  if (generationDemarrage === generation) cache = resultat;
  console.log(
    `${tous.length} articles -> ${resultat.sujets.length} sujets (${actifs.length} flux actifs)` +
      (generationDemarrage === generation ? "" : ", résultat obsolète ignoré")
  );
  return resultat;
}

async function obtenirSujets(force: boolean): Promise<CacheSujets> {
  if (!force && cache && Date.now() - cache.maj.getTime() <= DUREE_CACHE) {
    return cache;
  }

  if (recalculEnCours && recalculEnCours.generation === generation) {
    return recalculEnCours.promesse;
  }

  const generationDemarrage = generation;
  const promesse = recalculerSujets(generationDemarrage);
  recalculEnCours = { generation: generationDemarrage, promesse };

  try {
    return await promesse;
  } finally {
    if (recalculEnCours && recalculEnCours.promesse === promesse) {
      recalculEnCours = null;
    }
  }
}

// ------------------------------------------------------------
// 8. API ET DÉMARRAGE
// ------------------------------------------------------------
const app = express();
app.use(cors());

app.get("/api/sujets", async (req, res) => {
  try {
    const resultat = await obtenirSujets(req.query.force === "1");
    res.json(resultat.sujets);
  } catch (e) {
    console.error("Échec de l'agrégation", e);
    res.status(502).json({ erreur: "Agrégation des flux impossible" });
  }
});

app.get("/api/medias", (_req, res) => res.json(MEDIAS));

app.get("/api/sante", (_req, res) => {
  res.json({ ok: true, medias: MEDIAS.length, cache: cache?.maj ?? null });
});

app.post("/api/medias/:id/toggle", (req, res) => {
  const m = MEDIA_PAR_ID.get(req.params.id);
  if (!m) return res.status(404).json({ erreur: "Média inconnu" });

  m.actif = !m.actif;
  sauverEtat();

  // Invalide le cache et les calculs commencés avant ce changement.
  generation += 1;
  cache = null;
  res.json({ id: m.id, actif: m.actif });
});

chargerEtat();

// Render fournit PORT. Localement, le port 3000 est utilisé par défaut.
const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => console.log(`Mon Info backend sur http://localhost:${PORT}`));

// Sécurité : si ce service est accessible publiquement, l'endpoint toggle
// doit être protégé par une authentification adaptée avant partage de l'URL.
// Un jeton stocké dans le frontend ne constituerait pas une protection réelle.
