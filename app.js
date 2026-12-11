/* PayLink Express - app.js (étape 2)
   Code commun à toutes les pages : notifications, prix, données de démonstration.
   Les données sont gardées dans le téléphone (localStorage). À l'étape 6,
   elles seront remplacées par Supabase sans changer les pages. */
(function () {
  "use strict";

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

  /* ---------- Prix avec devise ---------- */
  var SYMBOLES = { USD: "$", EUR: "€", CDF: "FC", XOF: "FCFA" };

  function prix(montant, devise) {
    var decimales = (devise === "CDF" || devise === "XOF") ? 0 : 2;
    var nombre = new Intl.NumberFormat("fr-FR", {
      minimumFractionDigits: decimales,
      maximumFractionDigits: decimales
    }).format(montant);
    return nombre + " " + (SYMBOLES[devise] || devise);
  }

  /* ---------- Copier dans le presse-papiers ---------- */
  function copier(texte) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(texte);
    }
    return new Promise(function (ok, ko) {
      var t = document.createElement("textarea");
      t.value = texte;
      t.setAttribute("readonly", "");
      t.style.position = "fixed";
      t.style.opacity = "0";
      document.body.appendChild(t);
      t.select();
      var reussi = false;
      try { reussi = document.execCommand("copy"); } catch (e) { reussi = false; }
      t.remove();
      reussi ? ok() : ko(new Error("copie impossible"));
    });
  }

  /* ---------- Pages pas encore construites ---------- */
  document.addEventListener("click", function (e) {
    var lien = e.target.closest("[data-bientot]");
    if (lien) {
      e.preventDefault();
      toast("Cette page arrive bientôt.");
    }
  });

  /* =========================================================
     DONNÉES (mode démonstration, stockées dans le téléphone)
     ========================================================= */
  var CLES = {
    liens: "paylink_v1_liens",
    commandes: "paylink_v1_commandes",
    vendeur: "paylink_v1_vendeur"
  };
  var STATUTS = ["En attente", "Payé", "Livré"];
  var memoire = {};

  function lire(cle) {
    try {
      var v = window.localStorage.getItem(cle);
      if (v) { return JSON.parse(v); }
    } catch (e) { /* stockage indisponible */ }
    return memoire[cle] || null;
  }
  function ecrire(cle, valeur) {
    memoire[cle] = valeur;
    try { window.localStorage.setItem(cle, JSON.stringify(valeur)); } catch (e) { /* mémoire seulement */ }
  }

  function ilYa(jours, heures) {
    return new Date(Date.now() - ((jours * 24) + (heures || 0)) * 3600000).toISOString();
  }

  function graine() {
    var wa = "+221 70 000 00 00";
    var liens = [
      { id: "pagne-wax-premium", titre: "Pagne Wax Premium, 6 yards",
        description: "Coton 100 %, motifs wax éclatants. Livraison sous 48 h.",
        prix: 28, devise: "USD", whatsapp: wa,
        paiements: ["Orange Money", "Airtel Money", "M-Pesa", "Paiement à la livraison"],
        image: null, teinte: ["#1f6f8b", "#f2b632"], vues: 842, actif: true, cree: ilYa(40) },
      { id: "ecouteurs-bluetooth-pro", titre: "Écouteurs Bluetooth Pro",
        description: "Son clair, 24 h d'autonomie avec le boîtier de charge. Garantie 6 mois.",
        prix: 12500, devise: "XOF", whatsapp: wa,
        paiements: ["Wave", "Orange Money", "Carte bancaire", "Paiement à la livraison"],
        image: null, teinte: ["#12204a", "#5b7cfa"], vues: 615, actif: true, cree: ilYa(32) },
      { id: "pack-bissap-artisanal", titre: "Pack de 6 jus de bissap artisanal",
        description: "Fait maison, sans conservateur. Bouteilles de 33 cl, à servir bien frais.",
        prix: 12, devise: "EUR", whatsapp: wa,
        paiements: ["Carte bancaire", "Orange Money", "Wave"],
        image: null, teinte: ["#8e1b3a", "#e8566f"], vues: 390, actif: true, cree: ilYa(25) },
      { id: "sac-cuir-elegance", titre: "Sac à main en cuir Élégance",
        description: "Cuir véritable, fermeture zippée, deux compartiments. Existe en marron et noir.",
        prix: 45, devise: "USD", whatsapp: wa,
        paiements: ["M-Pesa", "Airtel Money", "Carte bancaire", "Paiement à la livraison"],
        image: null, teinte: ["#6b3f1d", "#c98b4e"], vues: 521, actif: true, cree: ilYa(18) },
      { id: "beurre-karite-bio", titre: "Beurre de karité bio, 250 g",
        description: "Pur et non raffiné, idéal pour la peau et les cheveux.",
        prix: 5500, devise: "XOF", whatsapp: wa,
        paiements: ["Wave", "Orange Money", "Paiement à la livraison"],
        image: null, teinte: ["#d9b44a", "#f4e3a6"], vues: 268, actif: true, cree: ilYa(10) },
      { id: "coque-renforcee", titre: "Coque de téléphone renforcée",
        description: "Résiste aux chutes, bords surélevés pour protéger l'écran.",
        prix: 25000, devise: "CDF", whatsapp: wa,
        paiements: ["M-Pesa", "Airtel Money", "Orange Money"],
        image: null, teinte: ["#178a5c", "#6fd3a5"], vues: 143, actif: false, cree: ilYa(6) }
    ];

    /* [indice du lien, nom, téléphone, adresse, quantité, paiement, statut, jours, heures] */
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
        id: "CMD-" + (1001 + i), lienId: l.id, produit: l.titre,
        prixUnitaire: l.prix, devise: l.devise, quantite: b[4], total: l.prix * b[4],
        client: { nom: b[1], telephone: b[2], adresse: b[3] },
        paiement: b[5], statut: b[6], date: ilYa(b[7], b[8])
      };
    });
    commandes.sort(function (a, b) { return a.date < b.date ? 1 : -1; });

    return {
      vendeur: { nom: "Boutique Démo", email: "demo@paylink.exemple", plan: "pro" },
      liens: liens,
      commandes: commandes
    };
  }

  function assurer() {
    if (!lire(CLES.liens) || !lire(CLES.commandes) || !lire(CLES.vendeur)) {
      var g = graine();
      ecrire(CLES.vendeur, g.vendeur);
      ecrire(CLES.liens, g.liens);
      ecrire(CLES.commandes, g.commandes);
    }
  }

  function slug(texte) {
    return String(texte).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "produit";
  }

  var donnees = {
    vendeur: function () { assurer(); return lire(CLES.vendeur); },

    /* Liens de vente */
    liens: function () { assurer(); return lire(CLES.liens); },
    lien: function (id) {
      return donnees.liens().filter(function (l) { return l.id === id; })[0] || null;
    },
    enregistrerLien: function (l) {
      var liens = donnees.liens();
      if (!l.id) {
        var base = slug(l.titre), id = base, n = 2;
        while (liens.some(function (x) { return x.id === id; })) { id = base + "-" + n++; }
        l.id = id;
        l.vues = 0;
        l.actif = l.actif !== false;
        l.cree = new Date().toISOString();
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

    /* Commandes */
    commandes: function () { assurer(); return lire(CLES.commandes); },
    ajouterCommande: function (c) {
      var l = donnees.lien(c.lienId);
      if (!l) { throw new Error("Lien introuvable"); }
      var liste = donnees.commandes();
      var max = liste.reduce(function (m, x) { return Math.max(m, parseInt(x.id.slice(4), 10) || 0); }, 1000);
      var commande = {
        id: "CMD-" + (max + 1), lienId: l.id, produit: l.titre,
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

    /* Statistiques */
    statsLien: function (id) {
      var cmds = donnees.commandes().filter(function (c) { return c.lienId === id; });
      var payees = cmds.filter(function (c) { return c.statut !== "En attente"; });
      var l = donnees.lien(id);
      return { vues: l ? (l.vues || 0) : 0, commandes: cmds.length, ventes: payees.length };
    },
    stats: function () {
      var TAUX_USD = { USD: 1, EUR: 1.08, XOF: 0.00167, CDF: 0.00036 }; /* taux indicatifs */
      var cmds = donnees.commandes();
      var parDevise = {}, totalUSD = 0;
      cmds.forEach(function (c) {
        if (c.statut === "En attente") { return; }
        parDevise[c.devise] = (parDevise[c.devise] || 0) + c.total;
        totalUSD += c.total * (TAUX_USD[c.devise] || 0);
      });
      return {
        commandes: cmds.length,
        liensActifs: donnees.liens().filter(function (l) { return l.actif; }).length,
        ventesParDevise: parDevise,
        totalEstimeUSD: totalUSD
      };
    },

    reinitialiser: function () {
      var g = graine();
      ecrire(CLES.vendeur, g.vendeur);
      ecrire(CLES.liens, g.liens);
      ecrire(CLES.commandes, g.commandes);
    }
  };

  /* ---------- Outils d'affichage ---------- */
  function visuel(lien) {
    if (lien.image) { return 'url("' + lien.image + '") center / cover'; }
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
    toast: toast, prix: prix, copier: copier, copierLien: copierLien,
    lienPartage: lienPartage, visuel: visuel, dateCourte: dateCourte,
    STATUTS: STATUTS, donnees: donnees
  };
})();
       
