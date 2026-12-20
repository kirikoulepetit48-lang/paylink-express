/* PayLink Express - app.js (étape 6 : Supabase)
   Comptes, liens, commandes et photos sont enregistrés en ligne.
   Les pages vendeur chargent d'abord la bibliothèque supabase-js (voir les balises <script>). */
(function () {
  "use strict";

  /* Ces deux valeurs sont publiques par conception : la sécurité est assurée
     par les règles d'accès (RLS) de la base de données, pas par le secret de la clé. */
  var SUPABASE_URL = "https://vhtcsjpxwbpbwhwsndrx.supabase.co";
  var SUPABASE_CLE = "sb_publishable_9fq7DiMS0YB0YgZ0WgBp6w_v17TNxHV";
  var BUCKET = "produits";
  var LIMITE_GRATUIT = 3;
  var STATUTS = ["En attente", "Payé", "Livré"];

  /* ---------- Style des éléments communs ---------- */
  var style = document.createElement("style");
  style.textContent =
    ".modale-fond{position:fixed;inset:0;z-index:100;background:rgba(18,32,74,.55);display:flex;align-items:flex-end;justify-content:center;padding:16px}" +
    "@media(min-width:560px){.modale-fond{align-items:center}}" +
    ".modale{width:100%;max-width:420px;background:#fff;border-radius:22px;padding:24px 22px 20px;box-shadow:0 30px 60px -20px rgba(18,32,74,.5)}" +
    ".modale h2{font-size:1.25rem;font-weight:800}" +
    ".modale p{margin-top:8px;color:#59627f}" +
    ".modale-actions{margin-top:20px;display:grid;gap:10px}" +
    ".chargement-page{padding:60px 20px;text-align:center;color:#59627f;font-weight:600}";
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
    }, 3200);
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

  /* ---------- Écran d'erreur bloquante (réseau coupé) ---------- */
  function bloquer(message) {
    var fond = document.createElement("div");
    fond.className = "modale-fond";
    var boite = document.createElement("div");
    boite.className = "modale";
    var h = document.createElement("h2"); h.textContent = "Connexion impossible";
    var p = document.createElement("p"); p.textContent = message;
    var actions = document.createElement("div"); actions.className = "modale-actions";
    var ok = document.createElement("button");
    ok.type = "button"; ok.className = "btn btn-primaire"; ok.textContent = "Réessayer";
    ok.addEventListener("click", function () { window.location.reload(); });
    actions.appendChild(ok);
    boite.appendChild(h); boite.appendChild(p); boite.appendChild(actions);
    fond.appendChild(boite);
    document.body.appendChild(fond);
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

  /* ---------- Photo : redimensionnement avant envoi ---------- */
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
     CONNEXION À SUPABASE
     ========================================================= */
  var client = null;
  function sb() {
    if (!client) {
      if (!window.supabase || !window.supabase.createClient) {
        throw new Error("Service indisponible. Vérifiez votre connexion et rechargez la page.");
      }
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_CLE, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      });
    }
    return client;
  }

  /* Traduit les erreurs techniques en messages clairs */
  function erreur(e) {
    if (e && e.fr) { return e; }
    var m = String((e && e.message) || e || "");
    var t = m.toLowerCase();
    var code = e && (e.code || e.error_code);
    var fr;
    if (/invalid login credentials/.test(t)) { fr = "Email ou mot de passe incorrect."; }
    else if (/already registered|already been registered|user_already_exists/.test(t + " " + code)) { fr = "Un compte existe déjà avec cet email. Connectez-vous."; }
    else if (/rate limit|too many|over_email_send_rate_limit/.test(t + " " + code)) { fr = "Trop de tentatives. Réessayez dans quelques minutes."; }
    else if (/failed to fetch|networkerror|load failed|network request failed|service indisponible/.test(t)) { fr = "Connexion impossible. Vérifiez votre réseau et réessayez."; }
    else if (/password should be at least|weak_password/.test(t + " " + code)) { fr = "Le mot de passe doit avoir au moins 6 caractères."; }
    else if (/email not confirmed/.test(t)) { fr = "Confirmez d'abord votre adresse email avec le lien reçu."; }
    else if (/signups not allowed|signup_disabled/.test(t + " " + code)) { fr = "Les inscriptions sont fermées pour le moment."; }
    else if (code === "P0001") { fr = m; }
    else if (code === "23514") { fr = "Certaines informations sont invalides. Vérifiez le formulaire."; }
    else if (code === "42501") { fr = "Action non autorisée."; }
    else { fr = "Une erreur est survenue. Réessayez dans un instant."; if (window.console) { console.error(e); } }
    var err = new Error(fr);
    err.fr = true;
    return err;
  }
  function verifier(res) {
    if (res && res.error) { throw erreur(res.error); }
    return res;
  }

  /* =========================================================
     ÉTAT EN MÉMOIRE (rempli depuis Supabase)
     ========================================================= */
  var etat = { user: null, liens: [], commandes: [], erreur: null };

  function versLien(r) {
    return {
      id: r.id, proprietaire: r.proprietaire, vendeur_nom: r.vendeur_nom || "",
      titre: r.titre, description: r.description || "", prix: Number(r.prix), devise: r.devise,
      whatsapp: r.whatsapp, paiements: r.paiements || [], image: r.image || null,
      teinte: r.teinte || null, vues: r.vues || 0, actif: !!r.actif, cree: r.cree
    };
  }
  function versCommande(r) {
    return {
      id: r.id || ("CMD-" + r.numero), numero: r.numero, lienId: r.lien_id !== undefined ? r.lien_id : r.lienId,
      produit: r.produit, prixUnitaire: Number(r.prix_unitaire !== undefined ? r.prix_unitaire : r.prixUnitaire),
      devise: r.devise, quantite: r.quantite, total: Number(r.total),
      client: r.client || { nom: r.client_nom, telephone: r.client_telephone, adresse: r.client_adresse },
      paiement: r.paiement, statut: r.statut, date: r.cree || r.date
    };
  }
  function versUtilisateur(authUser, profil) {
    return {
      id: authUser.id, email: authUser.email, nom: profil.nom, plan: profil.plan,
      whatsapp: profil.whatsapp || "", cree: profil.created_at
    };
  }

  function chargerTout(authUser) {
    return Promise.all([
      sb().from("profiles").select("nom, whatsapp, plan, created_at").eq("id", authUser.id).single(),
      sb().from("liens").select("*").order("cree", { ascending: false }),
      sb().from("commandes").select("*").order("cree", { ascending: false }).limit(500)
    ]).then(function (r) {
      verifier(r[0]); verifier(r[1]); verifier(r[2]);
      etat.user = versUtilisateur(authUser, r[0].data);
      etat.liens = r[1].data.map(versLien);
      etat.commandes = r[2].data.map(versCommande);
      etat.erreur = null;
      return etat.user;
    });
  }

  var promessePret = null;
  function pret() {
    if (!promessePret) {
      if (!window.supabase) {
        promessePret = Promise.resolve();
      } else {
        promessePret = sb().auth.getSession().then(function (r) {
          var session = r && r.data && r.data.session;
          if (!session) { etat.user = null; return; }
          return chargerTout(session.user).catch(function (e) {
            etat.erreur = erreur(e).message;
          });
        }, function () { etat.user = null; });
      }
    }
    return promessePret;
  }

  function slug(texte) {
    return String(texte).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "produit";
  }
  function normaliserEmail(e) { return String(e || "").trim().toLowerCase(); }

  /* =========================================================
     COMPTES
     ========================================================= */
  var auth = {
    pret: pret,
    utilisateur: function () { return etat.user; },

    inscrire: function (nom, email, mdp) {
      nom = String(nom || "").trim();
      email = normaliserEmail(email);
      if (nom.length < 2) { return Promise.reject(new Error("Entrez le nom de votre boutique.")); }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) { return Promise.reject(new Error("Cette adresse email n'est pas valide.")); }
      if (String(mdp || "").length < 6) { return Promise.reject(new Error("Le mot de passe doit avoir au moins 6 caractères.")); }
      return Promise.resolve().then(function () {
        return sb().auth.signUp({ email: email, password: mdp, options: { data: { nom: nom } } });
      }).then(function (res) {
        verifier(res);
        if (!res.data.session) {
          var e = new Error("Compte créé. Un email de confirmation vous a été envoyé : cliquez sur le lien qu'il contient, puis connectez-vous.");
          e.fr = true;
          throw e;
        }
        return chargerTout(res.data.user);
      }).catch(function (e) { throw erreur(e); });
    },

    connecter: function (email, mdp) {
      return Promise.resolve().then(function () {
        return sb().auth.signInWithPassword({ email: normaliserEmail(email), password: String(mdp || "") });
      }).then(function (res) {
        verifier(res);
        return chargerTout(res.data.user);
      }).catch(function (e) { throw erreur(e); });
    },

    deconnecter: function () {
      etat.user = null; etat.liens = []; etat.commandes = [];
      return Promise.resolve().then(function () { return sb().auth.signOut(); }).catch(function () { /* déjà déconnecté */ });
    },

    /* Pour les pages vendeur : attend le chargement, renvoie l'utilisateur ou redirige vers la connexion */
    exiger: function () {
      return pret().then(function () {
        if (etat.erreur) { bloquer(etat.erreur); return null; }
        if (!etat.user) {
          var page = window.location.pathname.split("/").pop() + window.location.search;
          window.location.replace("login.html?retour=" + encodeURIComponent(page));
          return null;
        }
        return etat.user;
      });
    },

    majProfil: function (champs) {
      var u = etat.user;
      var maj = {};
      if (champs.nom !== undefined) { maj.nom = champs.nom; }
      if (champs.whatsapp !== undefined) { maj.whatsapp = champs.whatsapp; }
      return Promise.resolve().then(function () {
        return sb().from("profiles").update(maj).eq("id", u.id).select("nom, whatsapp, plan, created_at").single();
      }).then(function (res) {
        verifier(res);
        etat.user = versUtilisateur({ id: u.id, email: u.email }, res.data);
        etat.liens.forEach(function (l) { l.vendeur_nom = res.data.nom; });
        return etat.user;
      }).catch(function (e) { throw erreur(e); });
    }
  };

  /* =========================================================
     PHOTOS (stockage Supabase)
     ========================================================= */
  var PREFIXE_PHOTO = "/storage/v1/object/public/" + BUCKET + "/";
  function cheminPhoto(url) {
    var i = url ? String(url).indexOf(PREFIXE_PHOTO) : -1;
    return i === -1 ? null : decodeURIComponent(String(url).slice(i + PREFIXE_PHOTO.length).split("?")[0]);
  }
  function supprimerPhoto(url) {
    var chemin = cheminPhoto(url);
    if (!chemin) { return Promise.resolve(); }
    return Promise.resolve().then(function () { return sb().storage.from(BUCKET).remove([chemin]); }).then(function () {}, function () {});
  }
  /* Renvoie l'adresse finale de la photo (envoie la nouvelle photo si besoin) */
  function preparerPhoto(l, ancienneUrl) {
    var neuve = l.image;
    if (!neuve) { return Promise.resolve({ url: null, envoyee: false }); }
    if (String(neuve).indexOf("data:") !== 0) { return Promise.resolve({ url: neuve, envoyee: false }); }
    var chemin = etat.user.id + "/" + (l.id || slug(l.titre)) + "-" + Date.now() + ".jpg";
    return fetch(neuve).then(function (r) { return r.blob(); }).then(function (blob) {
      return sb().storage.from(BUCKET).upload(chemin, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
    }).then(function (res) {
      verifier(res);
      return { url: sb().storage.from(BUCKET).getPublicUrl(chemin).data.publicUrl, envoyee: true };
    });
  }

  /* =========================================================
     DONNÉES
     ========================================================= */
  function trouver(id) {
    return etat.liens.filter(function (l) { return l.id === id; })[0] || null;
  }
  function remplacerEnCache(lien) {
    var trouve = false;
    etat.liens = etat.liens.map(function (x) { if (x.id === lien.id) { trouve = true; return lien; } return x; });
    if (!trouve) { etat.liens.unshift(lien); }
  }
  function insererLien(champs, base, essai) {
    var id = essai === 1 ? base : base + "-" + essai;
    var ligne = {}; Object.keys(champs).forEach(function (k) { ligne[k] = champs[k]; }); ligne.id = id;
    return sb().from("liens").insert(ligne).select().single().then(function (res) {
      if (res.error && res.error.code === "23505" && essai < 30) { return insererLien(champs, base, essai + 1); }
      verifier(res);
      return res.data;
    });
  }

  var donnees = {
    limiteGratuit: LIMITE_GRATUIT,
    nomVendeur: function (lien) { return (lien && lien.vendeur_nom) || "le vendeur"; },

    /* --- Espace vendeur (données chargées à l'ouverture de la page) --- */
    liens: function () { return etat.liens.slice(); },
    liensDe: function () { return etat.liens.slice(); },
    lien: function (id) { return trouver(id); },
    liensActifsDe: function () { return etat.liens.filter(function (l) { return l.actif; }).length; },
    peutActiver: function (utilisateur, idExclu) {
      if (utilisateur.plan === "pro") { return true; }
      var n = etat.liens.filter(function (l) { return l.actif && l.id !== idExclu; }).length;
      return n < LIMITE_GRATUIT;
    },
    commandes: function () { return etat.commandes.slice(); },
    commandesDe: function () { return etat.commandes.slice(); },

    enregistrerLien: function (l) {
      var existant = l.id ? trouver(l.id) : null;
      var photo = null;
      return Promise.resolve().then(function () {
        return preparerPhoto(l, existant ? existant.image : null);
      }).then(function (p) {
        photo = p;
        var champs = {
          titre: l.titre, description: l.description || "", prix: l.prix, devise: l.devise,
          whatsapp: l.whatsapp, paiements: l.paiements, image: p.url, teinte: l.teinte || null,
          actif: l.actif !== false
        };
        if (existant) {
          return sb().from("liens").update(champs).eq("id", l.id).select().single().then(function (res) { verifier(res); return res.data; });
        }
        return insererLien(champs, slug(l.titre), 1);
      }).then(function (ligne) {
        var lien = versLien(ligne);
        remplacerEnCache(lien);
        if (existant && existant.image && existant.image !== lien.image) { supprimerPhoto(existant.image); }
        return lien;
      }).catch(function (e) {
        if (photo && photo.envoyee) { supprimerPhoto(photo.url); }
        throw erreur(e);
      });
    },

    supprimerLien: function (id) {
      var l = trouver(id);
      return Promise.resolve().then(function () {
        return sb().from("liens").delete().eq("id", id);
      }).then(function (res) {
        verifier(res);
        etat.liens = etat.liens.filter(function (x) { return x.id !== id; });
        if (l) { supprimerPhoto(l.image); }
      }).catch(function (e) { throw erreur(e); });
    },

    basculerActif: function (id) {
      var l = trouver(id);
      if (!l) { return Promise.reject(new Error("Lien introuvable.")); }
      return Promise.resolve().then(function () {
        return sb().from("liens").update({ actif: !l.actif }).eq("id", id).select().single();
      }).then(function (res) {
        verifier(res);
        var lien = versLien(res.data);
        remplacerEnCache(lien);
        return lien;
      }).catch(function (e) { throw erreur(e); });
    },

    changerStatut: function (id, statut) {
      if (STATUTS.indexOf(statut) === -1) { return Promise.reject(new Error("Statut inconnu.")); }
      var numero = parseInt(String(id).slice(4), 10);
      return Promise.resolve().then(function () {
        return sb().from("commandes").update({ statut: statut }).eq("numero", numero).select().single();
      }).then(function (res) {
        verifier(res);
        var c = versCommande(res.data);
        etat.commandes = etat.commandes.map(function (x) { return x.id === c.id ? c : x; });
        return c;
      }).catch(function (e) { throw erreur(e); });
    },

    statsLien: function (id) {
      var l = trouver(id);
      var cmds = etat.commandes.filter(function (c) { return c.lienId === id; });
      return {
        vues: l ? l.vues : 0, commandes: cmds.length,
        ventes: cmds.filter(function (c) { return c.statut !== "En attente"; }).length
      };
    },
    stats: function () {
      var TAUX_USD = { USD: 1, EUR: 1.08, XOF: 0.00167, CDF: 0.00036 }; /* taux indicatifs */
      var parDevise = {}, totalUSD = 0;
      etat.commandes.forEach(function (c) {
        if (c.statut === "En attente") { return; }
        parDevise[c.devise] = (parDevise[c.devise] || 0) + c.total;
        totalUSD += c.total * (TAUX_USD[c.devise] || 0);
      });
      return {
        commandes: etat.commandes.length,
        enAttente: etat.commandes.filter(function (c) { return c.statut === "En attente"; }).length,
        liensActifs: etat.liens.filter(function (l) { return l.actif; }).length,
        ventesParDevise: parDevise, totalEstimeUSD: totalUSD
      };
    },

    /* --- Pages publiques (clients, sans compte) --- */
    lienPublic: function (id) {
      return Promise.resolve().then(function () {
        return sb().rpc("lien_public", { p_id: id });
      }).then(function (res) {
        verifier(res);
        return res.data ? versLien(res.data) : null;
      }).catch(function (e) { throw erreur(e); });
    },
    compterVue: function (id) {
      return Promise.resolve().then(function () { return sb().rpc("compter_vue", { p_id: id }); }).then(function () {}, function () {});
    },
    passerCommande: function (c) {
      return Promise.resolve().then(function () {
        return sb().rpc("passer_commande", {
          p_lien: c.lienId, p_quantite: c.quantite, p_nom: c.client.nom,
          p_tel: c.client.telephone, p_adresse: c.client.adresse, p_paiement: c.paiement
        });
      }).then(function (res) {
        verifier(res);
        return versCommande(res.data);
      }).catch(function (e) { throw erreur(e); });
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
    toast: toast, prix: prix, copier: copier, copierLien: copierLien, confirmer: confirmer, bloquer: bloquer,
    lienPartage: lienPartage, visuel: visuel, dateCourte: dateCourte,
    redimensionnerImage: redimensionnerImage,
    STATUTS: STATUTS, auth: auth, donnees: donnees
  };
})();
