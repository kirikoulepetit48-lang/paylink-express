/* PayLink Express - app.js (étape 1)
   Code commun à toutes les pages. */
(function () {
  "use strict";

  /* ---------- Notifications (toast) ---------- */
  var zone = document.createElement("div");
  zone.className = "toasts";
  zone.setAttribute("aria-live", "polite");
  document.body.appendChild(zone);

  function toast(message) {
    var el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    zone.appendChild(el);
    setTimeout(function () {
      el.classList.add("sortie");
      setTimeout(function () { el.remove(); }, 300);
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

  /* ---------- Pages pas encore construites ---------- */
  document.addEventListener("click", function (e) {
    var lien = e.target.closest("[data-bientot]");
    if (lien) {
      e.preventDefault();
      toast("Cette page arrive bientôt.");
    }
  });

  window.PayLink = { toast: toast, prix: prix };
})();
      
