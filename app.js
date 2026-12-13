/* PayLink Express - app.js (étape 4 : comptes, données, images, fenêtres)
   Mode démonstration : les données sont gardées dans le téléphone (localStorage).
   Elles seront remplacées par Supabase plus tard, sans changer les pages. */
(function () {
  "use strict";

  /* ---------- Style des éléments communs (fenêtre de confirmation) ---------- */
  var style = document.createElement("style");
  style.textContent =
    ".modale-fond{position:fixed;inset:0;z-index:100;background:rgba(18,32,74,.55);display:flex;align-items:flex-end;justify-content:center;padding:16px}" +
    "@media(min-width:560px){.modale-fond{align-items:center}}" +
    ".modale{width:100%;max-width:420px;background:#fff;border-radius:22px;padding:24px 22px 20px;box-shadow:0 30px 60px -20px rgba(18,32,74,.5)}" +
    ".modale h2{font-size:1.25rem;font-weight:800}" +
    ".modale p{margin-top:8px;color:#59627f}" +
    ".modale-actions{margin-top:20px;display:grid;gap:10px}";
  document.head.appendChild(style);

  /* ---------- Notifications (toast) ---------- */
  var zone = document.createElement("div");
  zone.className = "toasts";
  zone.setAttribute("aria-live", "polite");
  document.body.appendChild(zone);

  var courant = null, minuteur = null, retrait = null;
  function toast(message) {
    if (!courant) {
      courant = document.createElement("div");
      courant.className = "toast";
      zone.appendChild(courant);
    }
    courant.classList.remove("sortie");
    courant.textContent = message;
    clearTimeout(minuteur);
    clearTimeout(retrait);
    minuteur = setTimeout(function () {
      courant.classList.add("sortie");
      retrait = setTimeout(function () { courant.remove(); courant = null; }, 300);
    }, 2400);
  }

  /* ---------- Fenêtre de confirmation (remplace confirm()) ---------- */
  function confirmer(opts) {
    return new Promise(function (fin) {
      var fond = document.createElement("div");
      fond.className = "modale-fond";
      var boite = document.createElement("div");
      boite.className = "modale";
      boite.setAttribute("role", "dialog");
      boite.setAttribute("aria-modal", "true");
      var h = document.createElement("h2"); h.textContent = opts.titre;
      var p = document.createElement("p"); p.textContent = opts.texte || "";
      var actions = document.createElement("div"); actions.className = "modale-actions";
      var ok = document.createElement("button");
      ok.type = "button"; ok.className = "btn btn-primaire"; ok.textContent = opts.ok || "Confirmer";
      var non = document.createElement("button");
      non.type = "button"; non.className = "btn btn-contour"; non.textContent = "Annuler";
      actions.appendChild(ok); actions.appendChild(non);
      boite.appendChild(h); boite.appendChild(p); boite.appendChild(actions);
      fond.appendChild(boite);
      document.body.appendChild(fond);
      function fermer(valeur) { document.removeEventListener("keydown", touche); fond.remove(); fin(valeur); }
      function touche(e) { if (e.key === "Escape") { fermer(false); } }
      document.addEventListener("keydown", touche);
      ok.addEventListener("click", function () { fermer(true); });
      non.addEventListener("click", function () { fermer(false); });
      fond.addEventListener("click", function (e) { if (e.target === fond) { fermer(false); } });
      non.focus();
    });
  }

  /* ---------- Prix avec devise ---------- */
  var SYMBOLES = { USD: "$", EUR: "€", CDF: "FC", XOF: "FCFA" };
  function prix(montant, devise) {
    var decimales = (devise === "CDF" || devise === "XOF") ? 0 : 2;
    var nombre = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(montant);
    return nombre + " " + (SYMBOLES[devise] || devise);
  }

  /* ---------- Copier dans le presse-papiers ---------- */
  function copier(texte) {
    if (navigator.clipboard && window.isSecureContext) { return navigator.clipboard.writeText(texte); }
    return new Promise(function (ok, ko) {
      var t = document.createElement("textarea");
      t.value = texte; t.setAttribute("readonly", "");
      t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select();
      var reussi = false;
      try { reussi = document.execCommand("copy"); } catch (e) { reussi = false; }
      t.remove();
      reussi ? ok() : ko(new Error("copie impossible"));
    });
  }

  /* ---------- Photo : redimensionnement avant enregistrement ---------- */
  function redimensionnerImage(fichier, maxCote) {
    maxCote = maxCote || 900;
    return new Promise(function (ok, ko) {
      if (!fichier || !/^image\//.test(fichier.type)) { ko(new Error("Ce fichier n'est pas une image.")); return; }
      var lecteur = new FileReader();
      lecteur.onerror = function () { ko(new Error("Lecture impossible.")); };
      lecteur.onload = function () {
        var img = new Image();
        img.onerror = function () { ko(new Error("Image illisible.")); };
        img.onload = function () {
          var ratio = Math.min(1, maxCote / Math.max(img.width, img.height));
          var c = document.createElement("canvas");
          c.width = Math.round(img.width * ratio);
          c.height = Math.round(img.height * ratio);
          var g = c.getContext("2d");
          g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height);
          g.drawImage(img, 0, 0, c.width, c.height);
          ok(c.toDataURL("image/jpeg", 0.82));
        };
        img.src = lecteur.result;
      };
      lecteur.readAsDataURL(fichier);
    });
  }

  /* ---------- Pages pas encore construites ---------- */
  document.addEventListener("click", function (e) {
    var lien = e.target.closest("[data-bientot]");
    if (lien) { e.preventDefault(); toast("Cette page arrive bientôt."); }
  });

  /* =========================================================
     STOCKAGE (mode démonstration)
     ========================================================= */
  var CLES = {
    liens: "paylink_v2_liens", commandes: "paylink_v2_commandes",
    users: "paylink_v2_users", session: "paylink_v2_session"
  };
  var STATUTS = ["En attente", "Payé", "Livré"];
  var DEMO_EMAIL = "demo@paylink.exemple";
  var DEMO_MDP = "demo1234";
  var LIMITE_GRATUIT = 3;
  var memoire = {};

  function lire(cle) {
    try { var v = window.localStorage.getItem(cle); if (v) { return JSON.parse(v); } } catch (e) { /* indisponible */ }
    return memoire[cle] || null;
  }
  function ecrire(cle, valeur) {
    memoire[cle] = valeur;
    try { window.localStorage.setItem(cle, JSON.stringify(valeur)); } catch (e) { /* mémoire seulement */ }
  }
  function effacer(cle) {
    delete memoire[cle];
    try { window.localStorage.removeItem(cle); } catch (e) { /* rien */ }
  }
  function ilYa(jours, heures) {
    return new Date(Date.now() - ((jours * 24) + (heures || 0)) * 3600000).toISOString();
  }

  /* ---------- Données de démonstration ---------- */
  function graine() {
    var wa = "+221700000000";
    var P = DEMO_EMAIL;
    var liens = [
      { id: "pagne-wax-premium", titre: "Pagne Wax Premium, 6 yards",
        description: "Coton 100 %, motifs wax éclatants. Livraison sous 48 h.",
        prix: 28, devise: "USD", whatsapp: wa,
        paiements: ["Orange Money", "Airtel Money", "M-Pesa", "Paiement à la livraison"],
        image: "img/pagne-wax.svg", teinte: ["#1f6f8b", "#f2b632"], vues: 842, actif: true, cree: ilYa(40), proprietaire: P },
      { id: "ecouteurs-bluetooth-pro", titre: "Écouteurs Bluetooth Pro",
        description: "Son clair, 24 h d'autonomie avec le boîtier de charge. Garantie 6 mois.",
        prix: 12500, devise: "XOF", whatsapp: wa,
        paiements: ["Wave", "Orange Money", "Carte bancaire", "Paiement à la livraison"],
        image: "img/ecouteurs.svg", teinte: ["#12204a", "#5b7cfa"], vues: 615, actif: true, cree: ilYa(32), proprietaire: P },
      { id: "pack-bissap-artisanal", titre: "Pack de 6 jus de bissap artisanal",
        description: "Fait maison, sans conservateur. Bouteilles de 33 cl, à servir bien frais.",
        prix: 12, devise: "EUR", whatsapp: wa,
        paiements: ["Carte bancaire", "Orange Money", "Wave"],
        image: "img/bissap.svg", teinte: ["#8e1b3a", "#e8566f"], vues: 390, actif: true, cree: ilYa(25), proprietaire: P },
      { id: "sac-cuir-elegance", titre: "Sac à main en cuir Élégance",
        description: "Cuir véritable, fermeture zippée, deux compartiments. Existe en marron et noir.",
        prix: 45, devise: "USD", whatsapp: wa,
        paiements: ["M-Pesa", "Airtel Money", "Carte bancaire", "Paiement à la livraison"],
        image: "img/sac-cuir.svg", teinte: ["#6b3f1d", "#c98b4e"], vues: 521, actif: true, cree: ilYa(18), proprietaire: P },
      { id: "beurre-karite-bio", titre: "Beurre de karité bio, 250 g",
        description: "Pur et non raffiné, idéal pour la peau et les cheveux.",
        prix: 5500, devise: "XOF", whatsapp: wa,
        paiements: ["Wave", "Orange Money", "Paiement à la livraison"],
        image: "img/karite.svg", teinte: ["#d9b44a", "#f4e3a6"], vues: 268, actif: true, cree: ilYa(10), proprietaire: P },
      { id: "coque-renforcee", titre: "Coque de téléphone renforcée",
        description: "Résiste aux chutes, bords surélevés pour protéger l'écran.",
        prix: 25000, devise: "CDF", whatsapp: wa,
        paiements: ["M-Pesa", "Airtel Money", "Orange Money"],
        image: "img/coque.svg", teinte: ["#178a5c", "#6fd3a5"], vues: 143, actif: false, cree: ilYa(6), proprietaire: P }
    ];
    var brut = [
      [0, "Awa Diop", "+221 77 412 08 33", "Dakar, Médina, rue 11", 2, "Orange Money", "Livré", 12, 0],
      [0, "Grâce Mbuyi", "+243 81 220 45 19", "Kinshasa, Gombe, avenue de la Paix 14", 1, "M-Pesa", "Payé", 3, 4],
      [1, "Koffi Yao", "+225 07 58 21 40 66", "Abidjan, Cocody, Riviera 2", 1, "Wave", "Livré", 9, 0],
      [1, "Moussa Traoré", "+225 05 44 90 12 38", "Abidjan, Yopougon, Siporex", 2, "Orange Money", "Payé", 2, 3],
      [1, "Ibrahima Sow", "+221 76 305 77 21", "Dakar, Parcelles Assainies, unité 15", 1, "Paiement à la livraison", "En attente", 0, 2],
      [2, "Fatou Ndiaye", "+221 78 640 19 05", "Dakar, Mermoz, villa 8", 3, "Carte bancaire", "Livré", 15, 0],
      [2, "Jean-Marc N'Guessan", "+225 01 72 33 08 51", "Abidjan, Marcory, zone 4", 2, "Wave", "Payé", 5, 6],
      [3, "Patrick Kasongo", "+243 99 804 12 70", "Kinshasa, Limete, 7e rue", 1, "Airtel Money", "Livré", 14, 0],
      [3, "Nadège Bokoko", "+243 82 115 63 94", "Kinshasa, Ngaliema, Mont-Fleury", 1, "Carte bancaire", "En attente", 1, 5],
      [3, "Aminata Koné", "+225 07 11 68 25 90", "Abidjan, Plateau, avenue Franchet", 1, "Paiement à la livraison", "Payé", 6, 0],
      [4, "Mariama Diallo", "+221 70 928 46 12", "Dakar, Ouakam, rue OK 12", 4, "Wave", "Livré", 8, 0],
      [4, "Yves Kouadio", "+225 05 83 17 64 20", "Abidjan, Bingerville, cité des Cadres", 2, "Orange Money", "En attente", 0, 1],
      [5, "Dieudonné Tshibola", "+243 81 477 02 36", "Kinshasa, Lemba, avenue Kimwenza", 3, "M-Pesa", "Payé", 4, 0],
      [5, "Sarah Mutombo", "+243 97 360 85 41", "Kinshasa, Bandalungwa, rue Kasa-Vubu", 1, "Airtel Money", "Livré", 11, 0]
    ];
    var commandes = brut.map(function (b, i) {
      var l = liens[b[0]];
      return {
        id: "CMD-" + (1001 + i), lienId: l.id, proprietaire: P, produit: l.titre,
        prixUnitaire: l.prix, devise: l.devise, quantite: b[4], total: l.prix * b[4],
        client: { nom: b[1], telephone: b[2], adresse: b[3] },
        paiement: b[5], statut: b[6], date: ilYa(b[7], b[8])
      };
    });
    commandes.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    var users = [{
      email: DEMO_EMAIL, nom: "Boutique Démo", sel: "demo",
      hash: "0b4f60fc2fb69e00815522964df99036745829406a6c5a9ae198719e65595159",
      plan: "pro", whatsapp: wa, cree: ilYa(45)
    }];
    return { liens: liens, commandes: commandes, users: users };
  }

  function assurer() {
    if (!lire(CLES.liens) || !lire(CLES.commandes) || !lire(CLES.users)) {
      var g = graine();
      ecrire(CLES.users, g.users);
      ecrire(CLES.liens, g.liens);
      ecrire(CLES.commandes, g.commandes);
    }
  }

  function slug(texte) {
    return String(texte).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "produit";
  }

  /* =========================================================
     COMPTES (mode démonstration)
     ========================================================= */
  function empreinte(texte) {
    var octets = new TextEncoder().encode(texte);
    return window.crypto.subtle.digest("SHA-256", octets).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    });
  }
  function normaliserEmail(e) { return String(e || "").trim().toLowerCase(); }
  function sansSecret(u) {
    if (!u) { return null; }
    return { email: u.email, nom: u.nom, plan: u.plan, whatsapp: u.whatsapp || "", cree: u.cree };
  }
  function trouverUtilisateur(email) {
    assurer();
    var e = normaliserEmail(email);
    return lire(CLES.users).filter(function (u) { return u.email === e; })[0] || null;
  }

  var auth = {
    DEMO_EMAIL: DEMO_EMAIL, DEMO_MDP: DEMO_MDP,
    utilisateur: function () {
      var s = lire(CLES.session);
      return s ? sansSecret(trouverUtilisateur(s.email)) : null;
    },
    inscrire: function (nom, email, mdp) {
      nom = String(nom || "").trim();
      email = normaliserEmail(email);
      if (nom.length < 2) { return Promise.reject(new Error("Entrez le nom de votre boutique.")); }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) { return Promise.reject(new Error("Cette adresse email n'est pas valide.")); }
      if (String(mdp || "").length < 6) { return Promise.reject(new Error("Le mot de passe doit avoir au moins 6 caractères.")); }
      if (trouverUtilisateur(email)) { return Promise.reject(new Error("Un compte existe déjà avec cet email. Connectez-vous.")); }
      var sel = Math.random().toString(36).slice(2, 10);
      return empreinte(sel + mdp).then(function (hash) {
        var users = lire(CLES.users);
        users.push({ email: email, nom: nom, sel: sel, hash: hash, plan: "gratuit", whatsapp: "", cree: new Date().toISOString() });
        ecrire(CLES.users, users);
        ecrire(CLES.session, { email: email });
        return auth.utilisateur();
      });
    },
    connecter: function (email, mdp) {
      var u = trouverUtilisateur(email);
      var echec = new Error("Email ou mot de passe incorrect.");
      if (!u) { return Promise.reject(echec); }
      return empreinte(u.sel + String(mdp || "")).then(function (hash) {
        if (hash !== u.hash) { throw echec; }
        ecrire(CLES.session, { email: u.email });
        return auth.utilisateur();
      });
    },
    deconnecter: function () { effacer(CLES.session); },
    exiger: function () {
      var u = auth.utilisateur();
      if (!u) {
        var page = window.location.pathname.split("/").pop() + window.location.search;
        window.location.replace("login.html?retour=" + encodeURIComponent(page));
        return null;
      }
      return u;
    },
    majProfil: function (champs) {
      var s = lire(CLES.session);
      if (!s) { return; }
      var users = lire(CLES.users).map(function (u) {
        if (u.email === s.email) { Object.keys(champs).forEach(function (k) { u[k] = champs[k]; }); }
        return u;
      });
      ecrire(CLES.users, users);
    }
  };

  /* =========================================================
     DONNÉES : liens, commandes, statistiques
     ========================================================= */
  var donnees = {
    vendeur: function () { return auth.utilisateur() || sansSecret(trouverUtilisateur(DEMO_EMAIL)); },
    nomVendeur: function (lien) {
      var u = lien && lien.proprietaire ? trouverUtilisateur(lien.proprietaire) : null;
      return u ? u.nom : "le vendeur";
    },
    limiteGratuit: LIMITE_GRATUIT,

    liens: function () { assurer(); return lire(CLES.liens); },
    liensDe: function (email) {
      return donnees.liens().filter(function (l) { return l.proprietaire === normaliserEmail(email); });
    },
    lien: function (id) {
      return donnees.liens().filter(function (l) { return l.id === id; })[0] || null;
    },
    liensActifsDe: function (email) {
      return donnees.liensDe(email).filter(function (l) { return l.actif; }).length;
    },
    peutActiver: function (utilisateur, idExclu) {
      if (utilisateur.plan === "pro") { return true; }
      var n = donnees.liensDe(utilisateur.email).filter(function (l) { return l.actif && l.id !== idExclu; }).length;
      return n < LIMITE_GRATUIT;
    },
    enregistrerLien: function (l, email) {
      var liens = donnees.liens();
      if (!l.id) {
        var base = slug(l.titre), id = base, n = 2;
        while (liens.some(function (x) { return x.id === id; })) { id = base + "-" + n++; }
        l.id = id;
        l.vues = 0;
        l.actif = l.actif !== false;
        l.cree = new Date().toISOString();
        l.proprietaire = normaliserEmail(email || (auth.utilisateur() || {}).email);
        liens.unshift(l);
      } else {
        liens = liens.map(function (x) { return x.id === l.id ? l : x; });
      }
      ecrire(CLES.liens, liens);
      return l;
    },
    supprimerLien: function (id) {
      ecrire(CLES.liens, donnees.liens().filter(function (l) { return l.id !== id; }));
    },
    basculerActif: function (id) {
      var l = donnees.lien(id);
      if (l) { l.actif = !l.actif; donnees.enregistrerLien(l); }
      return l;
    },
    compterVue: function (id) {
      var l = donnees.lien(id);
      if (l) { l.vues = (l.vues || 0) + 1; donnees.enregistrerLien(l); }
    },

    commandes: function () { assurer(); return lire(CLES.commandes); },
    commandesDe: function (email) {
      return donnees.commandes().filter(function (c) { return c.proprietaire === normaliserEmail(email); });
    },
    ajouterCommande: function (c) {
      var l = donnees.lien(c.lienId);
      if (!l) { throw new Error("Lien introuvable"); }
      var liste = donnees.commandes();
      var max = liste.reduce(function (m, x) { return Math.max(m, parseInt(x.id.slice(4), 10) || 0); }, 1000);
      var commande = {
        id: "CMD-" + (max + 1), lienId: l.id, proprietaire: l.proprietaire, produit: l.titre,
        prixUnitaire: l.prix, devise: l.devise, quantite: c.quantite, total: l.prix * c.quantite,
        client: c.client, paiement: c.paiement, statut: "En attente", date: new Date().toISOString()
      };
      liste.unshift(commande);
      ecrire(CLES.commandes, liste);
      return commande;
    },
    changerStatut: function (id, statut) {
      if (STATUTS.indexOf(statut) === -1) { return; }
      ecrire(CLES.commandes, donnees.commandes().map(function (c) {
        if (c.id === id) { c.statut = statut; }
        return c;
      }));
    },

    statsLien: function (id) {
      var cmds = donnees.commandes().filter(function (c) { return c.lienId === id; });
      var l = donnees.lien(id);
      return {
        vues: l ? (l.vues || 0) : 0, commandes: cmds.length,
        ventes: cmds.filter(function (c) { return c.statut !== "En attente"; }).length
      };
    },
    stats: function (email) {
      var TAUX_USD = { USD: 1, EUR: 1.08, XOF: 0.00167, CDF: 0.00036 }; /* taux indicatifs */
      var cmds = email ? donnees.commandesDe(email) : donnees.commandes();
      var liens = email ? donnees.liensDe(email) : donnees.liens();
      var parDevise = {}, totalUSD = 0;
      cmds.forEach(function (c) {
        if (c.statut === "En attente") { return; }
        parDevise[c.devise] = (parDevise[c.devise] || 0) + c.total;
        totalUSD += c.total * (TAUX_USD[c.devise] || 0);
      });
      return {
        commandes: cmds.length,
        enAttente: cmds.filter(function (c) { return c.statut === "En attente"; }).length,
        liensActifs: liens.filter(function (l) { return l.actif; }).length,
        ventesParDevise: parDevise, totalEstimeUSD: totalUSD
      };
    },

    reinitialiser: function () {
      var g = graine();
      ecrire(CLES.users, g.users);
      ecrire(CLES.liens, g.liens);
      ecrire(CLES.commandes, g.commandes);
      effacer(CLES.session);
    }
  };

  /* ---------- Outils d'affichage ---------- */
  function visuel(lien) {
    if (lien.image) { return 'url("' + lien.image + '") center / cover no-repeat'; }
    var t = lien.teinte || ["#12204a", "#5b7cfa"];
    return "linear-gradient(135deg, " + t[0] + ", " + t[1] + ")";
  }
  function dateCourte(iso) {
    var d = new Date(iso), maintenant = new Date();
    var jour = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    var ecart = Math.round((jour(maintenant) - jour(d)) / 86400000);
    if (ecart === 0) { return "Aujourd'hui"; }
    if (ecart === 1) { return "Hier"; }
    return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  }
  function lienPartage(id) {
    return new URL("p.html?id=" + encodeURIComponent(id), window.location.href).href;
  }
  function copierLien(id) {
    return copier(lienPartage(id)).then(
      function () { toast("Lien copié !"); },
      function () { toast("Copie impossible. Copiez le lien à la main."); }
    );
  }

  window.PayLink = {
    toast: toast, prix: prix, copier: copier, copierLien: copierLien, confirmer: confirmer,
    lienPartage: lienPartage, visuel: visuel, dateCourte: dateCourte,
    redimensionnerImage: redimensionnerImage,
    STATUTS: STATUTS, auth: auth, donnees: donnees
  };
})();
