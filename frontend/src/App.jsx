// ============================================================
// Mon Info : frontend React (v3.2)
// Fichier : frontend/src/App.jsx
//
// Nouveautés v3.1 :
//   1. Rafraîchissement manuel avec /api/sujets?force=1.
//   2. Une erreur silencieuse conserve le fil déjà affiché.
//   3. Les réponses de requêtes obsolètes sont ignorées.
//   4. Les dates absentes ou invalides sont affichées honnêtement.
//   5. Les toggles vérifient la réponse HTTP et reviennent en arrière
//      en cas d'échec.
//   6. Couleurs actives nettoyées et segments dédupliqués par média.
//   7. Sigles sur les pastilles : l'information ne dépend pas que
//      de la couleur.
//   8. Navigation clavier dans les onglets et images en lazy loading.
//   9. Pas d'image de remplacement si le visuel est absent ou cassé.
// v3.2 : dégradés par orientation, sigles éditoriaux et contrastes des pastilles.
// ============================================================

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";

// Local : frontend/.env.local contient VITE_API_URL=http://localhost:3000
// Sans variable, le backend Render est utilisé.
const API = import.meta.env.VITE_API_URL || "https://mon-info-1.onrender.com";

// Dégradés par orientation : rose/rouge à gauche, jaune/orange au centre,
// puis bleu clair à bleu foncé à droite. Les sigles et les biais affichés
// en texte conservent l'information indépendamment de la couleur.
const DEGRADES = {
  // Centre-gauche : roses.
  lemonde: "linear-gradient(135deg, #fce7f3 0%, #f9a8d4 100%)",
  courrierinter: "linear-gradient(135deg, #fbcfe8 0%, #f472b6 100%)",
  // Gauche : rouges, avec des intensités distinctes.
  humanite: "linear-gradient(135deg, #dc2626 0%, #7f1d1d 100%)",
  mediapart: "linear-gradient(135deg, #b91c1c 0%, #991b1b 100%)",
  blast: "linear-gradient(135deg, #e11d48 0%, #881337 100%)",
  // Centre : jaunes et oranges.
  leparisien: "linear-gradient(135deg, #fef08a 0%, #f59e0b 100%)",
  ouestfrance: "linear-gradient(135deg, #fef9c3 0%, #eab308 100%)",
  bfmtv: "linear-gradient(135deg, #ffedd5 0%, #fb923c 100%)",
  franceinfo: "linear-gradient(135deg, #fef3c7 0%, #f59e0b 100%)",
  sciencesavenir: "linear-gradient(135deg, #fde68a 0%, #d97706 100%)",
  lequipe: "linear-gradient(135deg, #fff7ed 0%, #f97316 100%)",
  // Centre-droite : bleus clairs.
  figaro: "linear-gradient(135deg, #dbeafe 0%, #60a5fa 100%)",
  challenges: "linear-gradient(135deg, #eff6ff 0%, #93c5fd 100%)",
  // Droite : bleu très foncé pour CNEWS.
  cnews: "linear-gradient(135deg, #1e3a8a 0%, #172554 100%)",
};

// Texte foncé sur les dégradés clairs, blanc sur les dégradés foncés.
const TEXTES_PASTILLE = {
  lemonde: "#500724",
  courrierinter: "#500724",
  leparisien: "#451a03",
  ouestfrance: "#451a03",
  bfmtv: "#451a03",
  franceinfo: "#451a03",
  sciencesavenir: "#451a03",
  lequipe: "#451a03",
  figaro: "#172554",
  challenges: "#172554",
};

// Les sigles doublent l'information portée par les couleurs.
const SIGLES = {
  lemonde: "LeMon",
  figaro: "Fig",
  humanite: "Huma",
  leparisien: "LePar",
  ouestfrance: "OuFr",
  challenges: "CH",
  mediapart: "MED",
  bfmtv: "BFM",
  cnews: "CNEWS",
  franceinfo: "FrInfo",
  sciencesavenir: "ScAv",
  blast: "Blast",
  courrierinter: "CoInt",
  lequipe: "EQ",
};

const CATEGORIES = [
  "Tous",
  "Actualité",
  "Politique",
  "International",
  "Société",
  "Tech",
  "Science",
  "Sport",
];

function fraicheur(dateIso) {
  if (!dateIso) return "date inconnue";
  const timestamp = new Date(dateIso).getTime();
  if (Number.isNaN(timestamp)) return "date inconnue";

  const diff = Math.max(0, Date.now() - timestamp);
  const min = Math.floor(diff / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const j = Math.floor(h / 24);
  return `il y a ${j} j`;
}

export default function App() {
  const [sujets, setSujets] = useState(null);
  const [medias, setMedias] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [majEnCours, setMajEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [avertissement, setAvertissement] = useState(null);
  const [onglet, setOnglet] = useState("Tous");
  const [vueSources, setVueSources] = useState(false);
  const [imagesKO, setImagesKO] = useState({});
  const requeteChargement = useRef(0);

  // options.silencieux : ne remplace pas le fil par un écran d'erreur.
  // options.force : demande aussi un recalcul au backend.
  const charger = useCallback(async (options = {}) => {
    const { silencieux = false, force = false } = options;
    const numeroRequete = ++requeteChargement.current;

    if (silencieux) {
      setMajEnCours(true);
    } else {
      setChargement(true);
      setErreur(null);
    }

    try {
      const urlSujets = API + "/api/sujets" + (force ? "?force=1" : "");
      const [rS, rM] = await Promise.all([
        fetch(urlSujets),
        fetch(API + "/api/medias"),
      ]);

      if (!rS.ok) throw new Error("Backend injoignable (" + rS.status + ")");
      if (!rM.ok) throw new Error("Catalogue des médias injoignable (" + rM.status + ")");

      const [nouveauxSujets, nouveauxMedias] = await Promise.all([
        rS.json(),
        rM.json(),
      ]);

      // Une réponse plus ancienne ne doit pas écraser une réponse récente.
      if (numeroRequete !== requeteChargement.current) return;
      setSujets(nouveauxSujets);
      setMedias(nouveauxMedias);
      setAvertissement(null);
    } catch (e) {
      if (numeroRequete !== requeteChargement.current) return;
      if (silencieux) {
        setAvertissement("Mise à jour impossible. Le fil affiché peut ne plus être à jour.");
      } else {
        setErreur(e instanceof Error ? e.message : String(e));
      }
    } finally {
      if (numeroRequete === requeteChargement.current) {
        setChargement(false);
        setMajEnCours(false);
      }
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  const toggleMedia = async (id) => {
    // Mise à jour optimiste immédiate.
    setMedias((ms) =>
      ms.map((m) => (m.id === id ? { ...m, actif: !m.actif } : m))
    );
    setAvertissement(null);

    try {
      const reponse = await fetch(API + "/api/medias/" + id + "/toggle", {
        method: "POST",
      });
      if (!reponse.ok) throw new Error("Toggle refusé (" + reponse.status + ")");
    } catch {
      // Annulation locale puis resynchronisation avec le serveur.
      setMedias((ms) =>
        ms.map((m) => (m.id === id ? { ...m, actif: !m.actif } : m))
      );
      setAvertissement("La source n'a pas pu être modifiée.");
      charger({ silencieux: true });
      return;
    }

    // Le toggle a invalidé le cache : ce chargement déclenche le recalcul.
    charger({ silencieux: true });
  };

  const mediaById = useMemo(
    () => Object.fromEntries(medias.map((m) => [m.id, m])),
    [medias]
  );

  const sujetsFiltres = useMemo(() => {
    if (!sujets) return [];
    return onglet === "Tous"
      ? sujets
      : sujets.filter((x) => x.categorie === onglet);
  }, [sujets, onglet]);

  const marquerImageKO = (id) =>
    setImagesKO((etat) => (etat[id] ? etat : { ...etat, [id]: true }));

  const indexOnglet = CATEGORIES.indexOf(onglet);

  const gererClavierOnglets = (evenement, index) => {
    let nouvelIndex = null;
    if (evenement.key === "ArrowRight") nouvelIndex = (index + 1) % CATEGORIES.length;
    if (evenement.key === "ArrowLeft") nouvelIndex = (index - 1 + CATEGORIES.length) % CATEGORIES.length;
    if (evenement.key === "Home") nouvelIndex = 0;
    if (evenement.key === "End") nouvelIndex = CATEGORIES.length - 1;
    if (nouvelIndex === null) return;

    evenement.preventDefault();
    setOnglet(CATEGORIES[nouvelIndex]);
    document.getElementById(`onglet-${nouvelIndex}`)?.focus();
  };

  const s = {
    app: {
      fontFamily: "system-ui, sans-serif",
      maxWidth: 640,
      margin: "0 auto",
      padding: "0 0 40px",
      background: "#f8fafc",
      minHeight: "100vh",
    },
    header: {
      position: "sticky",
      top: 0,
      background: "white",
      borderBottom: "1px solid #e2e8f0",
      padding: "12px 16px",
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      zIndex: 10,
    },
    titre: { fontSize: 18, fontWeight: 800, margin: 0 },
    bouton: {
      background: "#0f172a",
      color: "white",
      border: "none",
      borderRadius: 8,
      padding: "8px 14px",
      fontSize: 13,
      cursor: "pointer",
    },
    boutonVert: {
      background: "#166534",
      color: "white",
      border: "none",
      borderRadius: 8,
      padding: "8px 14px",
      fontSize: 13,
      cursor: "pointer",
    },
    boutonGris: {
      background: "#64748b",
      color: "white",
      border: "none",
      borderRadius: 8,
      padding: "8px 14px",
      fontSize: 13,
      cursor: "pointer",
    },
    boutonRafraichir: {
      background: "white",
      color: "#0f172a",
      border: "1px solid #cbd5e1",
      borderRadius: 8,
      padding: "8px 10px",
      fontSize: 13,
      cursor: "pointer",
    },
    barreOnglets: {
      position: "sticky",
      top: 52,
      background: "white",
      display: "flex",
      gap: 6,
      overflowX: "auto",
      padding: "8px 12px",
      borderBottom: "1px solid #e2e8f0",
      zIndex: 9,
    },
    onglet: {
      border: "1px solid #cbd5e1",
      background: "white",
      borderRadius: 999,
      padding: "4px 12px",
      fontSize: 12,
      whiteSpace: "nowrap",
      cursor: "pointer",
      color: "#334155",
    },
    ongletActif: {
      border: "1px solid #0f172a",
      background: "#0f172a",
      color: "white",
      borderRadius: 999,
      padding: "4px 12px",
      fontSize: 12,
      whiteSpace: "nowrap",
      cursor: "pointer",
    },
    carte: {
      background: "white",
      borderRadius: 12,
      overflow: "hidden",
      boxShadow: "0 1px 3px rgba(0,0,0,.1)",
      margin: "12px 16px",
    },
    image: {
      width: "100%",
      height: 160,
      objectFit: "cover",
      display: "block",
      background: "#e2e8f0",
    },
    contenu: { padding: 14 },
    badgeDesaccord: {
      display: "inline-block",
      background: "#fef3c7",
      color: "#92400e",
      borderRadius: 999,
      fontSize: 11,
      padding: "2px 8px",
    },
    barreCouleurs: {
      display: "flex",
      height: 6,
    },
    ligneArticle: {
      display: "flex",
      gap: 8,
      alignItems: "flex-start",
      padding: "6px 0",
    },
    pastilleMedia: {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      minWidth: 32,
      height: 20,
      padding: "0 6px",
      borderRadius: 999,
      color: "white",
      fontSize: 9,
      fontWeight: 800,
      lineHeight: 1,
      whiteSpace: "nowrap",
      flexShrink: 0,
      marginTop: 2,
    },
    sourceLigne: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      background: "white",
      borderRadius: 12,
      padding: 14,
      margin: "0 16px 8px",
      boxShadow: "0 1px 2px rgba(0,0,0,.06)",
    },
    texteGris: { color: "#64748b" },
    bandeauMaj: {
      textAlign: "center",
      fontSize: 11,
      color: "#334155",
      padding: "6px 12px",
      background: "#f1f5f9",
    },
    bandeauErreur: {
      textAlign: "center",
      fontSize: 11,
      color: "#92400e",
      padding: "6px 12px",
      background: "#fef3c7",
    },
  };

  if (chargement) {
    return (
      <div style={{ ...s.app, textAlign: "center", paddingTop: 80, color: "#64748b" }}>
        Chargement des actualités…
      </div>
    );
  }

  if (erreur) {
    return (
      <div style={{ ...s.app, textAlign: "center", paddingTop: 80 }}>
        <p style={{ color: "#b91c1c", fontWeight: 600 }}>
          Impossible de joindre le backend
        </p>
        <p style={{ color: "#64748b", fontSize: 14 }}>{erreur}</p>
        <button
          style={{ ...s.bouton, marginTop: 12 }}
          onClick={() => charger({ force: true })}
        >
          Réessayer
        </button>
      </div>
    );
  }

  return (
    <div style={s.app}>
      <div style={s.header}>
        <h1 style={s.titre}>🇫🇷 Mon Info</h1>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            style={s.boutonRafraichir}
            onClick={() => charger({ silencieux: true, force: true })}
            aria-label="Forcer le rafraîchissement du fil"
            title="Forcer le rafraîchissement"
            disabled={majEnCours}
          >
            {majEnCours ? "⏳" : "⟳"}
          </button>
          <button
            style={vueSources ? s.boutonGris : s.bouton}
            onClick={() => setVueSources(true)}
            aria-pressed={vueSources}
          >
            Sources
          </button>
          <button
            style={vueSources ? s.bouton : s.boutonGris}
            onClick={() => setVueSources(false)}
            aria-pressed={!vueSources}
          >
            Fil ({sujetsFiltres.length})
          </button>
        </div>
      </div>

      {majEnCours ? (
        <div style={s.bandeauMaj} role="status">Mise à jour du fil…</div>
      ) : null}
      {avertissement ? (
        <div style={s.bandeauErreur} role="status">{avertissement}</div>
      ) : null}

      {vueSources ? (
        <div style={{ paddingTop: 12 }}>
          <p style={{ ...s.texteGris, fontSize: 12, margin: "0 16px 8px" }}>
            Activez ou désactivez vos sources. Le fil se met à jour en
            arrière-plan dès que le backend a recalculé.
          </p>
          {medias.map((m) => (
            <div
              key={m.id}
              style={{ ...s.sourceLigne, opacity: m.actif ? 1 : 0.55 }}
            >
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <span
                  style={{
                    ...s.pastilleMedia,
                    background: DEGRADES[m.id] || "#334155",
                    color: TEXTES_PASTILLE[m.id] || "#ffffff",
                  }}
                  title={m.nom}
                  aria-hidden="true"
                >
                  {SIGLES[m.id] || "?"}
                </span>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>
                    {m.nom}{" "}
                    <span style={{ ...s.texteGris, fontSize: 10 }}>
                      ({m.biais})
                    </span>
                  </div>
                  <div style={{ ...s.texteGris, fontSize: 10 }}>
                    {m.actif ? "● active" : "○ désactivée"}
                  </div>
                </div>
              </div>
              <button
                style={m.actif ? s.boutonVert : s.boutonGris}
                onClick={() => toggleMedia(m.id)}
                aria-pressed={m.actif}
                aria-label={`${m.actif ? "Désactiver" : "Activer"} ${m.nom}`}
              >
                {m.actif ? "ON" : "OFF"}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div style={s.barreOnglets} role="tablist" aria-label="Catégories">
            {CATEGORIES.map((c, index) => (
              <button
                key={c}
                id={`onglet-${index}`}
                role="tab"
                aria-selected={onglet === c}
                aria-controls="panel-fil"
                tabIndex={onglet === c ? 0 : -1}
                style={onglet === c ? s.ongletActif : s.onglet}
                onClick={() => setOnglet(c)}
                onKeyDown={(e) => gererClavierOnglets(e, index)}
              >
                {c}
              </button>
            ))}
          </div>

          <div
            id="panel-fil"
            role="tabpanel"
            aria-labelledby={`onglet-${indexOnglet}`}
          >
            {sujetsFiltres.map((sujet) => {
              const premier = sujet.articles[0];
              const idsMedias = sujet.articles
                .map((a) => a.mediaId)
                .filter((v, i, arr) => arr.indexOf(v) === i);

              const datePlusRecente = sujet.articles.reduce((max, a) => {
                if (!a.date) return max;
                const date = new Date(a.date);
                if (Number.isNaN(date.getTime())) return max;
                return max === null || date > max ? date : max;
              }, null);

              const dateIso = datePlusRecente
                ? datePlusRecente.toISOString()
                : null;

              return (
                <div key={sujet.id} style={s.carte}>
                  <div style={s.barreCouleurs} aria-hidden="true">
                    {idsMedias.map((id) => (
                      <div
                        key={id}
                        title={mediaById[id]?.nom || id}
                        style={{
                          flex: 1,
                          background: DEGRADES[id] || "#334155",
                        }}
                      />
                    ))}
                  </div>

                  {premier && premier.visuel && !imagesKO[sujet.id] ? (
                    <img
                      src={premier.visuel}
                      alt=""
                      loading="lazy"
                      style={s.image}
                      onError={() => marquerImageKO(sujet.id)}
                    />
                  ) : null}

                  <div style={s.contenu}>
                    <div
                      style={{
                        fontSize: 11,
                        color: "#64748b",
                        marginBottom: 4,
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <span>{sujet.categorie}</span>
                      <span
                        title={
                          datePlusRecente
                            ? datePlusRecente.toLocaleString("fr-FR")
                            : "Date non fournie par le flux"
                        }
                      >
                        {fraicheur(dateIso)}
                      </span>
                    </div>
                    <h2
                      style={{
                        fontSize: 15,
                        fontWeight: 700,
                        margin: "0 0 8px",
                        lineHeight: 1.35,
                      }}
                    >
                      {sujet.titre}
                    </h2>
                    <span
                      style={{
                        fontSize: 11,
                        color: "#334155",
                        background: "#f1f5f9",
                        borderRadius: 999,
                        padding: "2px 8px",
                      }}
                    >
                      {sujet.articles.length} média
                      {sujet.articles.length > 1 ? "s" : ""}
                    </span>{" "}
                    {sujet.desaccord ? (
                      <span style={s.badgeDesaccord}>
                        ⚡ désaccord de couverture
                      </span>
                    ) : null}

                    <div style={{ marginTop: 12 }}>
                      {sujet.articles.map((a) => {
                        const m = mediaById[a.mediaId];
                        const nomMedia = m ? m.nom : a.mediaId;
                        return (
                          <div key={`${a.mediaId}-${a.id}`} style={s.ligneArticle}>
                            <span
                              style={{
                                ...s.pastilleMedia,
                                background: DEGRADES[a.mediaId] || "#334155",
                                color: TEXTES_PASTILLE[a.mediaId] || "#ffffff",
                              }}
                              title={nomMedia}
                              aria-hidden="true"
                            >
                              {SIGLES[a.mediaId] || "?"}
                            </span>
                            <div>
                              <a
                                href={a.lien}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  color: "#1d4ed8",
                                  fontSize: 13,
                                  textDecoration: "none",
                                }}
                              >
                                {nomMedia} : {a.titre}
                              </a>
                              {m ? (
                                <span
                                  style={{
                                    ...s.texteGris,
                                    fontSize: 10,
                                    marginLeft: 6,
                                  }}
                                >
                                  ({m.biais})
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}

            {sujetsFiltres.length === 0 ? (
              <p style={{ ...s.texteGris, textAlign: "center", marginTop: 40 }}>
                Aucun sujet en {onglet} pour le moment.
              </p>
            ) : null}
          </div>
        </>
      )}

      <p
        style={{
          ...s.texteGris,
          textAlign: "center",
          fontSize: 11,
          marginTop: 24,
        }}
      >
        Mon Info : comparateur de couverture médiatique
      </p>
    </div>
  );
}
