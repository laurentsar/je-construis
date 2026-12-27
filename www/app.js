/*
 * app.js — interface de Je Construis.
 *
 * Un seul état (`P`, les paramètres du projet) alimente tout : dès qu'un champ
 * change, on recalcule et on redessine les six onglets. Il n'y a donc jamais
 * deux vérités à l'écran — la liste de matériaux, les plans et la marche à
 * suivre viennent tous du même calcul.
 *
 * Persistance : localStorage. Le projet courant est enregistré à chaque
 * modification (on ne perd rien en fermant l'app), les projets nommés sont
 * gardés à part, et les cases cochées de la marche à suivre sont retenues par
 * projet — un chantier dure des semaines.
 */
(function () {
  'use strict';

  var K_COURANT = 'jc:courant';
  var K_PROJETS = 'jc:projets';
  var K_PRIX = 'jc:prix';
  var K_COCHES = 'jc:coches';
  var K_ACTIF = 'jc:actif';
  var K_DALLE = 'jc:dalle';
  var K_BAR = 'jc:bar';

  var DEFAUT = {
    nom: 'Mon carport',
    // Terrain : c'est lui qui commande les dimensions quand `autoAjuster` est
    // vrai (le cas par défaut — on part toujours de la place qu'on a).
    terrainLongueur: 7, terrainLargeur: 5, recul: 0, autoAjuster: true,
    longueur: 6, largeur: 4,
    hautAvant: 2.8, hautArriere: 2.5,
    poteauxParRangee: 0,
    sectionPoteau: '150x150',
    entraxeChevrons: 0.6,
    debordHaut: 0.2, debordBas: 0.2, debordCote: 0.1,
    couverture: 'bac_acier',
    piedPoteau: 'reglable',
    essence: 'douglas',
    chargeSup: 0,
    plotCote: 0.5, plotProfondeur: 0.5,
    jambesDeForce: true,
    // Options : elles ne coûtent rien tant qu'elles sont décochées.
    solaire: false, panneau: 'p430', ensoleillement: 'centre', azimut: 'sud',
    onduleur: 'micro', maxPanneaux: 0, tauxAutoconso: 60, prixKwh: 0.25, prixRevente: 0.076,
    elec: false, distanceTableau: 20, nbPrises: 2, nbLampes: 2,
    borneVE: 'aucune', passageVehicule: true,
    prix: {}
  };

  // Préréglage « Pavillon bois » : pas un projet à part, juste des cotes de
  // départ pour le Carport — un grand pavillon ouvert à 5 travées, poteaux et
  // chevrons, repéré sur une photo partagée (pas de source technique ni de
  // licence claire, donc on ne reprend que les cotes générales, à ajuster).
  var PRESET_PAVILLON = {
    nom: 'Pavillon bois',
    autoAjuster: false,
    longueur: 7.8, largeur: 4.4,
    hautAvant: 2.95, hautArriere: 2.2,
    jambesDeForce: true
  };

  var P = charger(K_COURANT) || Object.assign({}, DEFAUT);
  P.prix = charger(K_PRIX) || P.prix || {};
  var R = null;                 // dernier résultat de calcul
  var coches = charger(K_COCHES) || {};
  // Projet actif : quel guide les onglets affichent en ce moment.
  // 'carport' (formulaire + calculs), 'gemma'/'flash'/'routeur' (guides
  // fixes) ou 'dalle' (calculateur indépendant, sans étapes à cocher).
  var projetActif = charger(K_ACTIF) || 'carport';

  // Calculateur de dalle béton : cinquième projet, un simple formulaire à
  // deux entrées/sorties (pas un chantier à cocher étape par étape), donc un
  // état à part plutôt qu'un fichier steps_dalle.js vide de sens.
  var DEFAUT_DALLE = { longueur: 6, largeur: 4, epaisseur: 0.15, dosage: 350, marge: 2 };
  var D = charger(K_DALLE) || Object.assign({}, DEFAUT_DALLE);

  // Bar d'extérieur : neuvième projet, paramétrique comme le carport (cotes →
  // matériaux, débit, plans, étapes) mais avec son propre moteur (bar.js) et
  // son propre état, pour ne pas mêler deux ouvrages dans `P`.
  var B = Object.assign({}, window.Bar ? Bar.DEFAUT : {}, charger(K_BAR) || {});
  var RB = null;

  // ------------------------------------------------------------------ outils
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function charger(k) {
    try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; }
  }
  function sauver(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function euros(x) {
    return Math.round(x).toLocaleString('fr-FR') + ' €';
  }

  // ------------------------------------------------------------ formulaire
  // Champs saisis en centimètres mais stockés en mètres : sur un chantier on
  // parle en centimètres pour les débords et les plots, en mètres pour le reste.
  var CHAMPS_CM = ['entraxeChevrons', 'debordHaut', 'debordBas', 'debordCote', 'plotCote', 'plotProfondeur'];

  function remplirSelects() {
    var sc = $('f_couverture');
    Object.keys(Calc.COUVERTURES).forEach(function (k) {
      sc.appendChild(new Option(Calc.COUVERTURES[k].nom, k));
    });
    var sp = $('f_piedPoteau');
    Object.keys(Calc.PIEDS_POTEAU).forEach(function (k) {
      sp.appendChild(new Option(Calc.PIEDS_POTEAU[k].nom, k));
    });
    var se = $('f_essence');
    Object.keys(Calc.ESSENCES).forEach(function (k) {
      se.appendChild(new Option(Calc.ESSENCES[k].nom, k));
    });
    [['f_panneau', Calc.PANNEAUX], ['f_ensoleillement', Calc.ENSOLEILLEMENT],
     ['f_azimut', Calc.AZIMUTS], ['f_borneVE', Calc.BORNES_VE]].forEach(function (paire) {
      var sel = $(paire[0]), dict = paire[1];
      Object.keys(dict).forEach(function (k) { sel.appendChild(new Option(dict[k].nom, k)); });
    });
  }

  function formVersEtat() {
    P.nom = $('f_nom').value || 'Mon carport';
    ['longueur', 'largeur', 'hautAvant', 'hautArriere',
     'terrainLongueur', 'terrainLargeur', 'recul'].forEach(function (k) {
      P[k] = parseFloat($('f_' + k).value) || 0;
    });
    P.autoAjuster = $('f_autoAjuster').checked;
    CHAMPS_CM.forEach(function (k) {
      P[k] = (parseFloat($('f_' + k).value) || 0) / 100;
    });
    P.poteauxParRangee = parseInt($('f_poteauxParRangee').value, 10) || 0;
    P.sectionPoteau = $('f_sectionPoteau').value;
    P.couverture = $('f_couverture').value;
    P.piedPoteau = $('f_piedPoteau').value;
    P.essence = $('f_essence').value;
    P.chargeSup = parseInt($('f_chargeSup').value, 10) || 0;
    P.jambesDeForce = $('f_jambesDeForce').checked;

    P.solaire = $('f_solaire').checked;
    P.panneau = $('f_panneau').value;
    P.ensoleillement = $('f_ensoleillement').value;
    P.azimut = $('f_azimut').value;
    P.onduleur = $('f_onduleur').value;
    ['maxPanneaux', 'tauxAutoconso', 'prixKwh', 'prixRevente',
     'distanceTableau', 'nbPrises', 'nbLampes'].forEach(function (k) {
      P[k] = parseFloat($('f_' + k).value) || 0;
    });
    P.elec = $('f_elec').checked;
    P.borneVE = $('f_borneVE').value;
    P.passageVehicule = $('f_passageVehicule').checked;
  }

  function etatVersForm() {
    $('f_nom').value = P.nom || '';
    ['longueur', 'largeur', 'hautAvant', 'hautArriere',
     'terrainLongueur', 'terrainLargeur', 'recul'].forEach(function (k) {
      $('f_' + k).value = P[k];
    });
    $('f_autoAjuster').checked = P.autoAjuster !== false;
    CHAMPS_CM.forEach(function (k) {
      $('f_' + k).value = Math.round((P[k] || 0) * 100);
    });
    $('f_poteauxParRangee').value = P.poteauxParRangee || 0;
    $('f_sectionPoteau').value = P.sectionPoteau;
    $('f_couverture').value = P.couverture;
    $('f_piedPoteau').value = P.piedPoteau;
    $('f_essence').value = P.essence;
    $('f_chargeSup').value = P.chargeSup || 0;
    $('f_jambesDeForce').checked = P.jambesDeForce !== false;

    $('f_solaire').checked = P.solaire === true;
    $('f_panneau').value = P.panneau || 'p430';
    $('f_ensoleillement').value = P.ensoleillement || 'centre';
    $('f_azimut').value = P.azimut || 'sud';
    $('f_onduleur').value = P.onduleur || 'micro';
    ['maxPanneaux', 'tauxAutoconso', 'prixKwh', 'prixRevente',
     'distanceTableau', 'nbPrises', 'nbLampes'].forEach(function (k) {
      $('f_' + k).value = P[k];
    });
    $('f_elec').checked = P.elec === true;
    $('f_borneVE').value = P.borneVE || 'aucune';
    $('f_passageVehicule').checked = P.passageVehicule !== false;
  }

  // ------------------------------------------------------------------ rendu
  // Quand le terrain commande, les deux champs de dimensions ne se saisissent
  // plus : ils AFFICHENT ce que le terrain permet. Un champ qu'on peut taper
  // mais qui est réécrit à la frappe suivante, c'est le meilleur moyen de faire
  // croire à un bug.
  function rendreTerrain() {
    var t = R.terrain, auto = t.auto;
    ['f_longueur', 'f_largeur'].forEach(function (id) {
      $(id).disabled = !!auto;
      $(id).style.opacity = auto ? 0.65 : 1;
    });
    if (auto) {
      $('f_longueur').value = R.parametres.longueur;
      $('f_largeur').value = R.parametres.largeur;
    }
    $('dimHint').innerHTML = auto
      ? '<strong>Dimensions calculées depuis ton terrain.</strong> Décoche « Adapter le carport au terrain » pour les saisir toi-même.'
      : 'La pente va du côté haut vers le côté bas, dans le sens de la largeur — comme sur un vrai monopente.';

    if (!t.actif) {
      $('terrainBilan').innerHTML = '<p class="hint">Renseigne les dimensions du terrain pour que l\'app cale l\'abri dedans.</p>';
      return;
    }
    $('terrainBilan').innerHTML = '<div class="resume-grid" style="margin-top:10px">' +
      '<div class="stat"><b>' + t.dispoL + ' × ' + t.dispoW + ' m</b><span>place utile après recul</span></div>' +
      '<div class="stat"><b>' + t.empriseToitureL + ' × ' + t.empriseToitureW + ' m</b><span>toiture (débords compris)</span></div>' +
      '<div class="stat"><b>' + t.empriseToitureM2 + ' m²</b><span>emprise réelle</span></div>' +
      '<div class="stat"><b>' + t.voitures + '</b><span>voiture(s) dessous</span></div>' +
      '</div>' +
      (t.margeL !== undefined
        ? '<p class="hint">Il reste ' + t.margeL + ' m dans la longueur et ' + t.margeW +
          ' m dans la largeur, toiture comprise.</p>'
        : '');
  }

  // Les réglages d'une option décochée n'ont rien à faire à l'écran : ils
  // donnent l'impression que l'option est active.
  function rendreOptions() {
    $('solaireForm').style.display = P.solaire ? '' : 'none';
    $('elecForm').style.display = P.elec ? '' : 'none';

    var sol = R.solaire;
    $('solaireBilan').innerHTML = (!sol || !sol.nb)
      ? (P.solaire ? '<p class="hint">Aucun panneau ne tient sur cette toiture.</p>' : '')
      : '<div class="resume-grid" style="margin-top:10px">' +
        '<div class="stat"><b>' + sol.nb + '</b><span>panneaux (' + sol.parRangee + ' × ' + sol.rangees +
          ', ' + sol.sens + ')</span></div>' +
        '<div class="stat"><b>' + sol.kwc + ' kWc</b><span>' + sol.surface + ' m² de panneaux</span></div>' +
        '<div class="stat"><b>' + sol.production.toLocaleString('fr-FR') + ' kWh</b><span>par an (facteur ' +
          sol.facteur + ')</span></div>' +
        '<div class="stat"><b>' + euros(sol.economie) + '</b><span>par an, estimé</span></div>' +
        '<div class="stat"><b>' + sol.poids + ' kg</b><span>ajoutés sur la charpente</span></div>' +
        '</div>' +
        '<p class="hint">Production indicative : ' + sol.ensoleillement.kwhParKwc + ' kWh/kWc en ' +
        esc(sol.ensoleillement.nom) + ', corrigés de l\'inclinaison (' + R.geometrie.angle +
        '°) et de l\'orientation (' + esc(sol.azimut.nom) + ').</p>';

    var e = R.elec;
    if (!e) { $('elecBilan').innerHTML = ''; return; }
    function circuit(nom, c) {
      if (!c) return '';
      return '<div class="stat"><b>' + c.section + ' mm²</b><span>' + nom + ' — chute ' +
        c.chutePct + ' %' + (c.disjoncteur ? ' · ' + c.disjoncteur + ' A' : '') + '</span></div>';
    }
    $('elecBilan').innerHTML = '<div class="resume-grid" style="margin-top:10px">' +
      circuit('prises', e.circuitPrises) + circuit('éclairage', e.circuitLumiere) +
      circuit('borne ' + (e.borne.kw || '') + (e.borne.kw ? ' kW' : ''), e.circuitBorne) +
      '<div class="stat"><b>' + e.longueurTranchee + ' m</b><span>de tranchée à ' +
        Math.round(e.profondeurTranchee * 100) + ' cm</span></div>' +
      '</div>' +
      '<p class="hint">Sections calculées sur le courant admissible ET la chute de tension ' +
      '(5 % maxi, 3 % pour l\'éclairage). Le raccordement au tableau reste l\'affaire d\'un électricien.</p>';
  }

  function rendreResume() {
    var g = R.geometrie, s = R.structure;
    // R.parametres, et non P : en mode terrain, ce sont les dimensions RETENUES
    // par le calcul qu'il faut afficher, pas celles saisies avant ajustement.
    var pr = R.parametres;
    var html = '<div class="resume-grid">' +
      stat(pr.longueur + ' × ' + pr.largeur + ' m', 'abri (entre poteaux)') +
      stat(Calc.arrondi(pr.longueur * pr.largeur, 1) + ' m²', 'emprise au sol') +
      stat(g.pentePct + ' %', 'pente (' + g.angle + '°)') +
      stat(s.nbPoteaux, 'poteaux') +
      stat(s.nbChevrons, 'chevrons') +
      stat(R.charges.volumeBois + ' m³', 'de bois (' + Math.round(R.charges.masseBois) + ' kg)') +
      stat(euros(R.devis.total), 'budget estimé') +
      (R.solaire && R.solaire.nb
        ? stat(R.solaire.kwc + ' kWc', R.solaire.production.toLocaleString('fr-FR') + ' kWh/an')
        : '') +
      (R.elec && R.elec.borne.kw
        ? stat(R.elec.borne.kw + ' kW', 'borne de recharge')
        : '') +
      '</div>';
    $('resume').innerHTML = html;

    function stat(v, s2) {
      return '<div class="stat"><b>' + esc(v) + '</b><span>' + esc(s2) + '</span></div>';
    }
  }

  function rendreAlertes() {
    var box = $('alertes');
    box.innerHTML = '';
    if (!R.alertes.length && !R.conseils.length) { box.style.display = 'none'; return; }
    box.style.display = '';
    R.alertes.forEach(function (a) {
      box.appendChild(el('div', 'alerte', '<span class="ico">⚠️</span><span>' + esc(a) + '</span>'));
    });
    R.conseils.forEach(function (c) {
      box.appendChild(el('div', 'conseil', '<span class="ico">💡</span><span>' + esc(c) + '</span>'));
    });
  }

  function rendreMateriaux() {
    var cats = {};
    R.materiaux.forEach(function (m) {
      (cats[m.categorie] = cats[m.categorie] || []).push(m);
    });
    var html = '';
    Object.keys(cats).forEach(function (cat) {
      html += '<div class="cat-title">' + esc(cat) + '</div>';
      html += '<table class="tbl"><tbody>';
      cats[cat].forEach(function (m) {
        html += '<tr><td><strong>' + esc(m.designation) + '</strong>' +
          (m.section ? '<div class="note">' + esc(m.section) + (m.longueur ? ' · ' + esc(m.longueur) : '') + '</div>' : '') +
          (m.note ? '<div class="note">' + esc(m.note) + '</div>' : '') +
          '</td><td class="qte">' + esc(m.qte) + '<div class="note">' + esc(m.unite) + '</div></td></tr>';
      });
      html += '</tbody></table>';
    });
    $('materiaux').innerHTML = html;
  }

  function rendrePrix() {
    var box = $('prixForm');
    if (box.dataset.built) return;      // les champs gardent le focus pendant la saisie
    box.dataset.built = '1';
    var libelles = {
      bois_m3: 'Bois (€ / m³)',
      couverture_m2: 'Couverture (€ / m²)',
      pied_poteau: 'Pied de poteau (€)',
      beton_sac: 'Sac de béton 35 kg (€)',
      equerre: 'Équerre / sabot (€)',
      visserie_forfait: 'Visserie (forfait €)'
    };
    Object.keys(libelles).forEach(function (k) {
      var lab = el('label', null, libelles[k]);
      var inp = el('input');
      inp.type = 'number';
      inp.step = '0.5';
      inp.value = (P.prix && P.prix[k] !== undefined) ? P.prix[k] : Calc.PRIX_DEFAUT[k];
      inp.addEventListener('input', function () {
        P.prix[k] = parseFloat(inp.value) || 0;
        sauver(K_PRIX, P.prix);
        recalculer(true);
      });
      lab.appendChild(inp);
      box.appendChild(lab);
    });
  }

  function rendreDevis() {
    var html = '';
    R.devis.lignes.forEach(function (d) {
      html += '<div class="devis-ligne"><span>' + esc(d.poste) + '</span><span>' + euros(d.montant) + '</span></div>';
    });
    html += '<div class="devis-total"><span>Total estimé</span><span>' + euros(R.devis.total) + '</span></div>';
    html += '<p class="hint">Hors outillage, location d\'engin et évacuation des déblais.</p>';
    $('devis').innerHTML = html;
  }

  function rendreDebit() {
    var html = '';
    R.debit.forEach(function (d) {
      html += '<div class="cat-title">' + esc(d.nom) + ' — ' + esc(d.section) + '</div>';
      if (d.surMesure) {
        html += '<div class="alerte"><span class="ico">⚠️</span><span>' + d.nb + ' pièce(s) de ' +
          d.longueur + ' m : au-delà des barres de 6 m, il faut commander sur mesure ou abouter au-dessus d\'un poteau.</span></div>';
        return;
      }
      html += '<p class="hint">' + d.nb + ' pièce(s) de ' + d.longueur + ' m → <strong>' + d.nbBarres +
        ' barre(s) de ' + d.barre + ' m</strong>, chute totale ' + d.chuteTotale + ' m.</p>';
      d.detail.forEach(function (b) {
        var total = d.barre;
        html += '<div class="barre">';
        b.coupes.forEach(function (c) {
          html += '<div class="piece" style="width:' + (c / total * 100) + '%">' + c + ' m</div>';
        });
        if (b.chute > 0.02) {
          html += '<div class="chute" style="width:' + (b.chute / total * 100) + '%">' +
            (b.chute >= 0.3 ? b.chute + ' m' : '') + '</div>';
        }
        html += '</div>';
      });
    });
    $('debit').innerHTML = html;
  }

  function rendrePlans() {
    $('plans').innerHTML = Plans.toutes(R).join('');
  }

  // Les quatre projets partagent le même onglet Étapes : seule la source des
  // étapes change selon le projet actif (calculée depuis R pour le carport,
  // fixe pour les trois autres), chacune avec ses cases cochées gardées sous
  // une clé dédiée.
  function rendreEtapesActif() {
    var etapes, cle, finMsg, enCoursMsg;
    if (projetActif === 'gemma') {
      if (!global_GemmaSteps()) return;
      etapes = window.GemmaSteps.construire();
      cle = '__gemma__';
      finMsg = ' — appareil monté, bravo !';
      enCoursMsg = ' — coche au fur et à mesure du montage.';
    } else if (projetActif === 'flash') {
      if (!global_FlashSteps()) return;
      etapes = window.FlashSteps.construire();
      cle = '__flash__';
      finMsg = ' — passerelle flashée, bravo !';
      enCoursMsg = ' — coche au fur et à mesure du flash.';
    } else if (projetActif === 'routeur') {
      if (!global_RouteurSteps()) return;
      etapes = window.RouteurSteps.construire();
      cle = '__routeur__';
      finMsg = ' — routeur en service, bravo !';
      enCoursMsg = ' — coche au fur et à mesure du montage.';
    } else if (projetActif === 'ecran') {
      if (!global_EcranSteps()) return;
      etapes = window.EcranSteps.construire();
      cle = '__ecran__';
      finMsg = ' — tableau de bord en place, bravo !';
      enCoursMsg = ' — coche au fur et à mesure du montage.';
    } else if (projetActif === 'proxmox') {
      if (!global_ProxmoxSteps()) return;
      etapes = window.ProxmoxSteps.construire();
      cle = '__proxmox__';
      finMsg = ' — Proxmox en service, bravo !';
      enCoursMsg = ' — coche au fur et à mesure de l\'installation.';
    } else if (projetActif === 'veilleuse') {
      if (!global_VeilleuseSteps()) return;
      etapes = window.VeilleuseSteps.construire();
      cle = '__veilleuse__';
      finMsg = ' — veilleuse en service, bravo !';
      enCoursMsg = ' — coche au fur et à mesure du montage.';
    } else if (projetActif === 'bar') {
      if (!RB) RB = Bar.calculer(B);
      etapes = Bar.etapes(RB);
      cle = '__bar__';
      finMsg = ' — à la tienne, bravo !';
      enCoursMsg = ' — coche au fur et à mesure du chantier.';
    } else if (projetActif === 'dalle') {
      // Pas d'étapes à cocher : c'est un calculateur, pas un chantier.
      // L'onglet lui-même est masqué (voir appliquerProjetActif).
      $('etapes').innerHTML = '';
      return;
    } else {
      etapes = Steps.construire(R);
      cle = P.nom || 'projet';
      finMsg = ' — terminé, bravo !';
      enCoursMsg = ' — coche au fur et à mesure du chantier.';
    }

    var fait = coches[cle] || {};
    var box = $('etapes');
    box.innerHTML = '';

    etapes.forEach(function (e, i) {
      var done = !!fait[e.id];
      var card = el('div', 'etape' + (done ? ' done' : ''));

      var head = el('div', 'etape-head');
      head.innerHTML = '<div class="etape-num">' + (done ? '✓' : (i + 1)) + '</div>' +
        '<div class="etape-titre">' + esc(e.titre) + '<div class="etape-duree">⏱ ' + esc(e.duree) + '</div></div>' +
        '<div style="font-size:18px">' + (done ? '☑' : '☐') + '</div>';
      head.addEventListener('click', function (ev) {
        // Un clic sur la case coche, un clic ailleurs déplie : deux gestes, un
        // seul bandeau, sans bouton minuscule à viser.
        if (ev.target === head.lastElementChild) {
          fait[e.id] = !fait[e.id];
          coches[cle] = fait;
          sauver(K_COCHES, coches);
          rendreEtapesActif();
        } else {
          card.classList.toggle('open');
        }
      });

      var body = el('div', 'etape-body');
      var html = '';
      if (e.outils && e.outils.length) {
        html += '<div class="outils">🧰 ' + e.outils.map(esc).join(' · ') + '</div>';
      }
      if (e.images && e.images.length) {
        html += '<div class="etape-photos">' + e.images.map(function (img) {
          return '<figure><img src="' + esc(img.src) + '" alt="' + esc(img.alt) + '" loading="lazy" />' +
            '<figcaption>' + esc(img.alt) + '</figcaption></figure>';
        }).join('') + '</div>';
      }
      html += '<ul>' + e.details.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul>';
      if (e.code) html += '<pre class="code-bloc">' + esc(e.code) + '</pre>';
      if (e.attention) html += '<div class="encart attention">⚠️ ' + esc(e.attention) + '</div>';
      if (e.astuce) html += '<div class="encart astuce">💡 ' + esc(e.astuce) + '</div>';
      body.innerHTML = html;

      card.appendChild(head);
      card.appendChild(body);
      box.appendChild(card);
    });

    var nb = etapes.filter(function (e) { return fait[e.id]; }).length;
    $('progressBar').style.width = (nb / etapes.length * 100) + '%';
    $('progressText').textContent = nb + ' étape(s) sur ' + etapes.length +
      (nb === etapes.length ? finMsg : enCoursMsg);
  }

  function global_GemmaSteps() {
    return window.GemmaSteps && typeof window.GemmaSteps.construire === 'function';
  }

  function global_FlashSteps() {
    return window.FlashSteps && typeof window.FlashSteps.construire === 'function';
  }

  function global_RouteurSteps() {
    return window.RouteurSteps && typeof window.RouteurSteps.construire === 'function';
  }

  function global_EcranSteps() {
    return window.EcranSteps && typeof window.EcranSteps.construire === 'function';
  }

  function global_ProxmoxSteps() {
    return window.ProxmoxSteps && typeof window.ProxmoxSteps.construire === 'function';
  }

  function global_VeilleuseSteps() {
    return window.VeilleuseSteps && typeof window.VeilleuseSteps.construire === 'function';
  }

  // Bascule les onglets partagés sur le contenu du projet actif : Projet/
  // Matériaux/Infos gardent leur rôle avec un contenu adapté, tandis que
  // Débit et Plans (n'ont de sens que pour le carport) et Étapes (n'a de
  // sens que pour un chantier à cocher, pas pour le calculateur de dalle)
  // sont carrément masqués de la barre plutôt que d'afficher du vide.
  function appliquerProjetActif() {
    var c = projetActif === 'carport';
    var g = projetActif === 'gemma';
    var f = projetActif === 'flash';
    var r = projetActif === 'routeur';
    var e = projetActif === 'ecran';
    var x = projetActif === 'proxmox';
    var v = projetActif === 'veilleuse';
    var d = projetActif === 'dalle';
    var b = projetActif === 'bar';

    $('projetCarportBody').style.display = c ? '' : 'none';
    $('projetGemmaBody').style.display = g ? '' : 'none';
    $('projetFlashBody').style.display = f ? '' : 'none';
    $('projetRouteurBody').style.display = r ? '' : 'none';
    $('projetEcranBody').style.display = e ? '' : 'none';
    $('projetProxmoxBody').style.display = x ? '' : 'none';
    $('projetVeilleuseBody').style.display = v ? '' : 'none';
    $('projetDalleBody').style.display = d ? '' : 'none';
    $('projetBarBody').style.display = b ? '' : 'none';

    $('materiauxCarportBody').style.display = c ? '' : 'none';
    $('materiauxGemmaBody').style.display = g ? '' : 'none';
    $('materiauxFlashBody').style.display = f ? '' : 'none';
    $('materiauxRouteurBody').style.display = r ? '' : 'none';
    $('materiauxEcranBody').style.display = e ? '' : 'none';
    $('materiauxProxmoxBody').style.display = x ? '' : 'none';
    $('materiauxVeilleuseBody').style.display = v ? '' : 'none';
    $('materiauxDalleBody').style.display = d ? '' : 'none';
    $('materiauxBarBody').style.display = b ? '' : 'none';

    $('tabDebit').style.display = (c || b) ? '' : 'none';
    $('tabPlans').style.display = (c || b) ? '' : 'none';
    $('debit').style.display = b ? 'none' : '';
    $('debitHint').style.display = b ? 'none' : '';
    $('plans').style.display = b ? 'none' : '';
    $('debitBar').style.display = b ? '' : 'none';
    $('plansBar').style.display = b ? '' : 'none';
    $('tabEtapes').style.display = d ? 'none' : '';

    $('etapesTitre').textContent = c ? 'Marche à suivre' : g ? 'Marche à suivre du montage' : f ? 'Marche à suivre du flash' : 'Marche à suivre du montage';

    $('infosCarportBody').style.display = c ? '' : 'none';
    $('infosGemmaBody').style.display = g ? '' : 'none';
    $('infosFlashBody').style.display = f ? '' : 'none';
    $('infosRouteurBody').style.display = r ? '' : 'none';
    $('infosEcranBody').style.display = e ? '' : 'none';
    $('infosProxmoxBody').style.display = x ? '' : 'none';
    $('infosVeilleuseBody').style.display = v ? '' : 'none';
    $('infosDalleBody').style.display = d ? '' : 'none';
    $('infosBarBody').style.display = b ? '' : 'none';

    if (d) { etatVersFormDalle(); recalculerDalle(); }
    if (b) { etatVersFormBar(); recalculerBar(); }
    rendreEtapesActif();
  }

  function choisirProjet(nom) {
    projetActif = nom;
    sauver(K_ACTIF, nom);
    appliquerProjetActif();
  }

  function rendrePied() {
    var pied = Calc.PIEDS_POTEAU[P.piedPoteau];
    $('piedDetail').innerHTML =
      '<p class="hint">' + esc(pied.note) + '</p>' +
      '<div class="pc">' +
      '<div><b style="color:var(--ok)">Pour</b><ul>' +
        pied.pour.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
      '<div><b style="color:var(--bad)">Contre</b><ul>' +
        pied.contre.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
      '</div>';
    $('couvHint').textContent = Calc.COUVERTURES[P.couverture].note +
      ' Pente minimale : ' + Calc.COUVERTURES[P.couverture].penteMini + ' %.';
  }

  // --------------------------------------------------- calculateur de dalle
  // Reprend la méthode d'une infographie courante : volume de la dalle ×
  // dosage en kg de ciment par m³, converti en sacs de 35 kg.
  function calculerDalle() {
    var longueur = +D.longueur || 0, largeur = +D.largeur || 0, epaisseur = +D.epaisseur || 0;
    var dosage = +D.dosage || 0, marge = +D.marge || 0;
    var volume = longueur * largeur * epaisseur;
    var kgCiment = volume * dosage;
    var sacs = Math.ceil(kgCiment / 35);
    return { volume: volume, kgCiment: kgCiment, sacs: sacs, sacsAvecMarge: sacs + marge };
  }

  function formVersEtatDalle() {
    ['longueur', 'largeur', 'epaisseur', 'dosage', 'marge'].forEach(function (k) {
      D[k] = parseFloat($('d_' + k).value) || 0;
    });
  }

  function etatVersFormDalle() {
    ['longueur', 'largeur', 'epaisseur', 'dosage', 'marge'].forEach(function (k) {
      $('d_' + k).value = D[k];
    });
  }

  function rendreDalle() {
    var r = calculerDalle();
    var resumeHtml = '<div class="resume-grid">' +
      '<div class="stat"><b>' + Calc.arrondi(r.volume, 2) + ' m³</b><span>Volume de béton</span></div>' +
      '<div class="stat"><b>' + Math.round(r.kgCiment).toLocaleString('fr-FR') + ' kg</b><span>Ciment nécessaire</span></div>' +
      '<div class="stat"><b>' + r.sacs + '</b><span>Sacs de 35 kg</span></div>' +
      '<div class="stat"><b>' + r.sacsAvecMarge + '</b><span>Sacs avec marge</span></div>' +
      '</div>';
    $('dalleResume').innerHTML = resumeHtml;

    $('materiauxDalleBody').innerHTML =
      '<div class="card">' +
      '<h2>Matériel à prévoir</h2>' +
      '<div style="overflow-x:auto"><table class="tbl"><tbody>' +
      '<tr><td><strong>Ciment</strong></td><td>Pour ' + Calc.arrondi(r.volume, 2) + ' m³ à ' + (D.dosage || 0) + ' kg/m³</td><td class="qte">' + r.sacsAvecMarge + ' sacs 35 kg</td></tr>' +
      '<tr><td><strong>Sable</strong></td><td>Proportion à respecter selon le dosage retenu (voir Infos)</td><td class="qte">—</td></tr>' +
      '<tr><td><strong>Gravier</strong></td><td>Proportion à respecter selon le dosage retenu (voir Infos)</td><td class="qte">—</td></tr>' +
      '<tr><td><strong>Eau</strong></td><td>Quantité selon la consistance recherchée du béton</td><td class="qte">—</td></tr>' +
      '</tbody></table></div>' +
      '<p class="hint" style="margin-top:12px">' + r.sacsAvecMarge + ' sacs de ciment de 35 kg incluent une marge de sécurité de ' + (D.marge || 0) + ' sac(s), pour ne pas s\'arrêter en cours de coulage.</p>' +
      '</div>';
  }

  function recalculerDalle() {
    rendreDalle();
    sauver(K_DALLE, D);
  }

  // ------------------------------------------------------- bar d'extérieur
  var CHAMPS_BAR = ['modele', 'essence', 'longueur', 'profondeur', 'hauteur', 'hauteurHaute', 'niveaux', 'facade'];
  var NUM_BAR = { longueur: 1, profondeur: 1, hauteur: 1, hauteurHaute: 1, niveaux: 1 };

  function remplirSelectsBar() {
    [['b_modele', Bar.MODELES], ['b_essence', Bar.ESSENCES]].forEach(function (paire) {
      var sel = $(paire[0]);
      Object.keys(paire[1]).forEach(function (k) { sel.appendChild(new Option(paire[1][k].nom, k)); });
    });
  }

  function formVersEtatBar() {
    var ancien = B.modele;
    CHAMPS_BAR.forEach(function (k) {
      var v = $('b_' + k).value;
      B[k] = NUM_BAR[k] ? (parseFloat(v) || 0) : v;
    });
    B.repose = $('b_repose').checked;
    // Changer de modèle propose la hauteur haute qui lui va le mieux.
    if (B.modele !== ancien) {
      B.hauteurHaute = B.modele === 'pergola' ? 2.3 : 2.0;
      $('b_hauteurHaute').value = B.hauteurHaute;
    }
  }

  function etatVersFormBar() {
    CHAMPS_BAR.forEach(function (k) { $('b_' + k).value = B[k]; });
    $('b_repose').checked = !!B.repose;
  }

  function rendreBar() {
    var r = RB;
    $('b_hauteurHauteLbl').style.display = B.modele === 'comptoir' ? 'none' : '';
    $('barModeleHint').textContent = Bar.MODELES[r.dims.modele].note;

    function stat(v, t) { return '<div class="stat"><b>' + v + '</b><span>' + t + '</span></div>'; }
    var html = '<div class="resume-grid">' +
      stat(Calc.arrondi(r.dims.L, 2) + ' × ' + Calc.arrondi(r.dims.P, 2) + ' m', 'Ossature') +
      stat(Math.round(r.dims.H * 100) + ' cm', 'Hauteur comptoir') +
      stat(r.nbPieces, 'Pièces de bois') +
      stat(r.mlBois + ' m', 'Bois à acheter') +
      stat('~' + euros(r.budget.total), 'Budget indicatif') +
      '</div>';
    r.alertes.forEach(function (a) {
      html += '<div class="alerte"><span class="ico">⚠️</span><span>' + esc(a) + '</span></div>';
    });
    $('barResume').innerHTML = html;

    // Matériaux : bois groupé par section, puis quincaillerie.
    var m = '<div class="card"><h2>Bois — ' + esc(Bar.ESSENCES[r.entree.essence].nom) + '</h2>';
    r.alertes.forEach(function (a) {
      m += '<div class="alerte"><span class="ico">⚠️</span><span>' + esc(a) + '</span></div>';
    });
    var parSec = {};
    r.pieces.forEach(function (p) { (parSec[p.sec] = parSec[p.sec] || []).push(p); });
    r.debit.forEach(function (d) {
      m += '<div class="cat-title">' + esc(d.section) + ' — ' + esc(d.role) + '</div>' +
        '<div style="overflow-x:auto"><table class="tbl"><tbody>';
      parSec[d.sec].forEach(function (p) {
        m += '<tr><td>' + esc(p.nom) + '</td><td class="qte">' + p.nb + ' × ' + Calc.arrondi(p.long * 100, 1) + ' cm</td></tr>';
      });
      m += '<tr><td class="note">À commander</td><td class="qte">' + d.commande + '</td></tr>';
      m += '</tbody></table></div>';
    });
    m += '</div><div class="card"><h2>Quincaillerie et finition</h2><div style="overflow-x:auto"><table class="tbl"><tbody>';
    r.quinc.forEach(function (q) {
      m += '<tr><td><strong>' + esc(q.nom) + '</strong><div class="note">' + esc(q.note) + '</div></td><td class="qte">' + esc(q.qte) + '</td></tr>';
    });
    m += '</tbody></table></div></div>' +
      '<div class="card"><h2>Budget indicatif</h2>' +
      '<div class="devis-ligne"><span>Bois</span><span>' + euros(r.budget.bois) + '</span></div>' +
      '<div class="devis-ligne"><span>Quincaillerie et finition</span><span>' + euros(r.budget.quinc) + '</span></div>' +
      '<div class="devis-total"><span>Total estimé</span><span>' + euros(r.budget.total) + '</span></div>' +
      '<p class="hint">Prix de négoce indicatifs, hors outillage. Pas un devis.</p></div>';
    $('materiauxBarBody').innerHTML = m;

    // Débit : même rendu en barres que le carport.
    var dh = '';
    r.debit.forEach(function (d) {
      dh += '<div class="cat-title">' + esc(d.section) + ' — ' + esc(d.role) + '</div>' +
        '<p class="hint">' + d.nbPieces + ' pièce(s) → <strong>' + d.commande + '</strong>, chute totale ' + d.chute + ' m.</p>';
      d.detail.forEach(function (bb) {
        // Largeur proportionnelle à la barre : une 2,4 m se voit plus courte qu'une 4 m.
        dh += '<div class="barre" style="width:' + (bb.longueur / d.barre * 100) + '%">';
        bb.coupes.forEach(function (c) {
          dh += '<div class="piece" style="width:' + (c / bb.longueur * 100) + '%">' + Math.round(c * 100) + '</div>';
        });
        if (bb.chute > 0.02) {
          dh += '<div class="chute" style="width:' + (bb.chute / bb.longueur * 100) + '%">' +
            (bb.chute >= 0.3 ? Math.round(bb.chute * 100) : '') + '</div>';
        }
        dh += '</div>';
      });
    });
    $('debitBar').innerHTML = '<p class="hint">Cotes de coupe en centimètres. Le calcul essaie les barres de 2,4 / 3 / 4 / 5 m et garde la longueur qui fait acheter le moins de bois.</p>' + dh;

    $('plansBar').innerHTML = Bar.plans(r).join('');
  }

  function recalculerBar() {
    RB = Bar.calculer(B);
    rendreBar();
    rendreEtapesActif();
    sauver(K_BAR, B);
  }

  function rendreProjets() {
    var liste = charger(K_PROJETS) || [];
    var box = $('projets');
    box.innerHTML = '';

    // Projet permanent : le Traducteur Gemma. Ce n'est pas un carport (il n'a
    // pas de cotes), on l'épingle donc en tête de la liste et son ouverture
    // mène au guide de montage, pas au formulaire dimensions.
    var gem = el('div', 'projet');
    gem.innerHTML = '<div style="flex:1"><div class="p-nom">🌍 Traducteur Gemma</div>' +
      '<div class="p-sub">Traducteur vocal hors ligne · guide de montage</div></div>';
    var gemOpen = el('button', null, '📂');
    gemOpen.title = 'Ouvrir le guide de montage';
    gemOpen.addEventListener('click', function () {
      choisirProjet('gemma');
      montrerOnglet('projet');
    });
    gem.appendChild(gemOpen);
    box.appendChild(gem);

    // Idem pour la passerelle Zigbee : ce n'est pas un carport non plus, on
    // l'épingle juste après le Traducteur Gemma.
    var fla = el('div', 'projet');
    fla.innerHTML = '<div style="flex:1"><div class="p-nom">📡 Passerelle Zigbee</div>' +
      '<div class="p-sub">Flash firmware open source · guide pas à pas</div></div>';
    var flaOpen = el('button', null, '📂');
    flaOpen.title = 'Ouvrir le guide de flash';
    flaOpen.addEventListener('click', function () {
      choisirProjet('flash');
      montrerOnglet('projet');
    });
    fla.appendChild(flaOpen);
    box.appendChild(fla);

    // Idem pour le routeur solaire, épinglé après la passerelle Zigbee.
    var rou = el('div', 'projet');
    rou.innerHTML = '<div style="flex:1"><div class="p-nom">🔆 Routeur solaire</div>' +
      '<div class="p-sub">Route le surplus PV vers une charge · guide pas à pas</div></div>';
    var rouOpen = el('button', null, '📂');
    rouOpen.title = 'Ouvrir le guide de montage';
    rouOpen.addEventListener('click', function () {
      choisirProjet('routeur');
      montrerOnglet('projet');
    });
    rou.appendChild(rouOpen);
    box.appendChild(rou);

    var bar = el('div', 'projet');
    bar.innerHTML = '<div style="flex:1"><div class="p-nom">🍹 Bar d\'extérieur</div>' +
      '<div class="p-sub">Comptoir, étagère haute ou pergola · cotes → matériaux</div></div>';
    var barOpen = el('button', null, '📂');
    barOpen.title = 'Ouvrir le bar';
    barOpen.addEventListener('click', function () {
      choisirProjet('bar');
      montrerOnglet('projet');
    });
    bar.appendChild(barOpen);
    box.appendChild(bar);

    // Idem pour le calculateur de dalle, épinglé en dernier.
    var dal = el('div', 'projet');
    dal.innerHTML = '<div style="flex:1"><div class="p-nom">🧱 Dalle béton</div>' +
      '<div class="p-sub">Calcule le ciment nécessaire · volume → sacs</div></div>';
    var dalOpen = el('button', null, '📂');
    dalOpen.title = 'Ouvrir le calculateur';
    dalOpen.addEventListener('click', function () {
      choisirProjet('dalle');
      montrerOnglet('projet');
    });
    dal.appendChild(dalOpen);
    box.appendChild(dal);

    // Idem pour l'écran domotique, épinglé en dernier.
    var ecr = el('div', 'projet');
    ecr.innerHTML = '<div style="flex:1"><div class="p-nom">🖥️ Écran domotique</div>' +
      '<div class="p-sub">Écran AliExpress 15 € → dashboard Home Assistant</div></div>';
    var ecrOpen = el('button', null, '📂');
    ecrOpen.title = 'Ouvrir le guide de montage';
    ecrOpen.addEventListener('click', function () {
      choisirProjet('ecran');
      montrerOnglet('projet');
    });
    ecr.appendChild(ecrOpen);
    box.appendChild(ecr);

    var pmx = el('div', 'projet');
    pmx.innerHTML = '<div style="flex:1"><div class="p-nom">🍓 Proxmox sur Raspberry Pi 5</div>' +
      '<div class="p-sub">Pimox → serveur de VM + Home Assistant</div></div>';
    var pmxOpen = el('button', null, '📂');
    pmxOpen.title = 'Ouvrir le guide d\'installation';
    pmxOpen.addEventListener('click', function () {
      choisirProjet('proxmox');
      montrerOnglet('projet');
    });
    pmx.appendChild(pmxOpen);
    box.appendChild(pmx);
    // Idem pour la veilleuse anti-trébuchement, épinglée en dernier.
    var veil = el('div', 'projet');
    veil.innerHTML = '<div style="flex:1"><div class="p-nom">💡 Veilleuse ESPHome</div>' +
      '<div class="p-sub">Carte à 5 € + capteur de présence · guide pas à pas</div></div>';
    var veilOpen = el('button', null, '📂');
    veilOpen.title = 'Ouvrir le guide de montage';
    veilOpen.addEventListener('click', function () {
      choisirProjet('veilleuse');
      montrerOnglet('projet');
    });
    veil.appendChild(veilOpen);
    box.appendChild(veil);

    if (!liste.length) {
      box.appendChild(el('p', 'hint',
        'Aucun carport enregistré pour l\'instant. Le carport en cours est gardé automatiquement.'));
      return;
    }
    liste.forEach(function (pr, i) {
      var d = el('div', 'projet');
      d.innerHTML = '<div style="flex:1"><div class="p-nom">' + esc(pr.nom) + '</div>' +
        '<div class="p-sub">' + pr.longueur + ' × ' + pr.largeur + ' m · ' +
        esc((Calc.COUVERTURES[pr.couverture] || {}).nom || '') + '</div></div>';
      var open = el('button', null, '📂');
      open.title = 'Ouvrir';
      open.addEventListener('click', function () {
        P = Object.assign({}, DEFAUT, pr);
        etatVersForm();
        choisirProjet('carport');
        recalculer();
        montrerOnglet('projet');
        toast('Projet « ' + pr.nom + ' » chargé.');
      });
      var del = el('button', null, '🗑');
      del.title = 'Supprimer';
      del.addEventListener('click', function () {
        liste.splice(i, 1);
        sauver(K_PROJETS, liste);
        rendreProjets();
        toast('Projet supprimé.');
      });
      d.appendChild(open);
      d.appendChild(del);
      box.appendChild(d);
    });
  }

  // ------------------------------------------------------------- orchestration
  function recalculer(silencieux) {
    R = Calc.calculer(P);
    rendreTerrain();
    rendreOptions();
    rendreResume();
    rendreAlertes();
    rendreMateriaux();
    rendrePrix();
    rendreDevis();
    rendreDebit();
    rendrePlans();
    rendreEtapesActif();
    rendrePied();
    sauver(K_COURANT, P);
    if (!silencieux && R.alertes.length) {
      // Rien de bloquant : l'onglet Matériaux affiche le détail.
    }
  }

  function montrerOnglet(nom) {
    document.querySelectorAll('.tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.tab === nom);
    });
    document.querySelectorAll('.panel').forEach(function (p) {
      p.classList.toggle('active', p.id === 'tab-' + nom);
    });
    window.scrollTo(0, 0);
  }

  function texteMateriaux() {
    var pr = R.parametres;
    var l = ['JE CONSTRUIS — ' + (pr.nom || 'Carport'),
      pr.longueur + ' m × ' + pr.largeur + ' m · hauteurs ' + pr.hautAvant + ' / ' + pr.hautArriere + ' m',
      'Pente ' + R.geometrie.pentePct + ' % · toiture ' + R.terrain.empriseToitureL + ' × ' +
        R.terrain.empriseToitureW + ' m (' + R.terrain.empriseToitureM2 + ' m²)',
      ''];
    var cat = '';
    R.materiaux.forEach(function (m) {
      if (m.categorie !== cat) { cat = m.categorie; l.push('— ' + cat.toUpperCase() + ' —'); }
      l.push('• ' + m.qte + ' ' + m.unite + '  ' + m.designation +
        (m.section ? '  (' + m.section + (m.longueur ? ', ' + m.longueur : '') + ')' : ''));
    });
    l.push('', 'Budget estimé : ' + euros(R.devis.total) + ' (indicatif)');
    return l.join('\n');
  }

  // ------------------------------------------------------------------ départ
  function init() {
    remplirSelects();
    remplirSelectsBar();
    etatVersForm();

    // Toute modification recalcule : pas de bouton « valider » à oublier.
    document.querySelectorAll('input, select').forEach(function (input) {
      if (input.closest('#prixForm') || input.closest('#projetBarBody')) return;
      input.addEventListener('input', function () {
        formVersEtat();
        recalculer();
      });
      input.addEventListener('change', function () {
        formVersEtat();
        recalculer();
      });
    });

    document.querySelectorAll('.tab').forEach(function (t) {
      t.addEventListener('click', function () { montrerOnglet(t.dataset.tab); });
    });

    $('btnSave').addEventListener('click', function () {
      var liste = charger(K_PROJETS) || [];
      var copie = JSON.parse(JSON.stringify(P));
      var i = liste.findIndex(function (x) { return x.nom === copie.nom; });
      if (i >= 0) liste[i] = copie; else liste.push(copie);
      sauver(K_PROJETS, liste);
      rendreProjets();
      toast('Projet « ' + copie.nom + ' » enregistré.');
    });

    $('btnNew').addEventListener('click', function () {
      P = Object.assign({}, DEFAUT, { prix: P.prix });
      P.nom = 'Carport ' + new Date().toLocaleDateString('fr-FR');
      etatVersForm();
      choisirProjet('carport');
      recalculer();
      toast('Nouveau projet.');
    });

    $('btnProjets').addEventListener('click', function () {
      montrerOnglet('infos');
      rendreProjets();
    });

    $('homeCarport').addEventListener('click', function () {
      choisirProjet('carport');
      montrerOnglet('projet');
    });

    $('homeGemma').addEventListener('click', function () {
      choisirProjet('gemma');
      montrerOnglet('projet');
    });

    $('homeFlash').addEventListener('click', function () {
      choisirProjet('flash');
      montrerOnglet('projet');
    });

    $('homeRouteur').addEventListener('click', function () {
      choisirProjet('routeur');
      montrerOnglet('projet');
    });

    $('homeDalle').addEventListener('click', function () {
      choisirProjet('dalle');
      montrerOnglet('projet');
    });

    document.querySelectorAll('#projetDalleBody input').forEach(function (input) {
      input.addEventListener('input', function () {
        formVersEtatDalle();
        recalculerDalle();
      });
    });

    $('homeBar').addEventListener('click', function () {
      choisirProjet('bar');
      montrerOnglet('projet');
    });

    document.querySelectorAll('#projetBarBody input, #projetBarBody select').forEach(function (input) {
      ['input', 'change'].forEach(function (ev) {
        input.addEventListener(ev, function () {
          formVersEtatBar();
          recalculerBar();
        });
      });
    });

    $('homeEcran').addEventListener('click', function () {
      choisirProjet('ecran');
      montrerOnglet('projet');
    });

    $('homeProxmox').addEventListener('click', function () {
      choisirProjet('proxmox');
      montrerOnglet('projet');
    });

    $('homeVeilleuse').addEventListener('click', function () {
      choisirProjet('veilleuse');
      montrerOnglet('projet');
    });

    $('homePavillon').addEventListener('click', function () {
      P = Object.assign({}, DEFAUT, PRESET_PAVILLON, { prix: P.prix });
      etatVersForm();
      choisirProjet('carport');
      recalculer();
      montrerOnglet('projet');
      toast('Pavillon bois chargé — ajuste les cotes à ton terrain.');
    });

    $('btnCopyMat').addEventListener('click', function () {
      var txt = texteMateriaux();
      if (navigator.clipboard) {
        navigator.clipboard.writeText(txt).then(function () { toast('Liste copiée.'); },
          function () { toast('Copie impossible.'); });
      } else {
        toast('Copie non disponible ici.');
      }
    });

    $('btnPrint').addEventListener('click', function () { window.print(); });

    $('verChip').textContent = 'v' + (window.APP_VERSION || '');
    $('verText').textContent = window.APP_VERSION || '';

    recalculer();
    appliquerProjetActif();
    rendreProjets();

    if (window.AutoBackup && AutoBackup.mount) {
      try { AutoBackup.mount($('backupPanel')); } catch (e) {}
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
