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

  // Registre des projets : l'accueil, les onglets et la progression en sont
  // déduits. Ajouter un projet = une ligne ici + ses trois blocs HTML
  // (projetXBody, materiauxXBody, infosXBody).
  // src : module d'étapes ; fin / cours : textes de la barre de progression.
  var PROJETS = [
    { id: 'carport', cat: 'Gros œuvre', ico: '🏗️', nom: 'Carport bois', sub: 'Cotes, matériaux, plans et étapes', fin: 'terminé, bravo !', cours: 'du chantier' },
    { id: 'pavillon', cat: 'Gros œuvre', ico: '🏛️', nom: 'Pavillon bois', sub: 'Modèle prêt à ajuster, dans le Carport' },
    { id: 'dalle', cat: 'Gros œuvre', ico: '🧱', nom: 'Dalle béton', sub: 'Calcul du volume et des sacs de ciment' },
    { id: 'metal', cat: 'Atelier', ico: '🔩', nom: 'Imprimante 3D métal', sub: 'Machine open source à poudre et laser', src: 'MetalSteps', fin: 'première pièce imprimée, bravo !', cours: 'du montage' },
    { id: 'routeur', cat: 'Énergie et domotique', ico: '🔆', nom: 'Routeur solaire', sub: 'Envoie le surplus solaire vers un appareil', src: 'RouteurSteps', fin: 'routeur en service, bravo !', cours: 'du montage' },
    { id: 'veilleuse', cat: 'Énergie et domotique', ico: '💡', nom: 'Veilleuse ESPHome', sub: 'Carte à 5 € et capteur de présence', src: 'VeilleuseSteps', fin: 'veilleuse en service, bravo !', cours: 'du montage' },
    { id: 'ecran', cat: 'Énergie et domotique', ico: '🖥️', nom: 'Écran domotique', sub: 'Petit écran à 15 € pour Home Assistant', src: 'EcranSteps', fin: 'tableau de bord en place, bravo !', cours: 'du montage' },
    { id: 'flash', cat: 'Énergie et domotique', ico: '📡', nom: 'Passerelle Zigbee', sub: 'Micrologiciel libre pour la Lidl Silvercrest', src: 'FlashSteps', fin: 'passerelle flashée, bravo !', cours: 'du flash' },
    { id: 'proxmox', cat: 'Informatique', ico: '🍓', nom: 'Proxmox sur Raspberry Pi 5', sub: 'Petit serveur et Home Assistant', src: 'ProxmoxSteps', fin: 'Proxmox en service, bravo !', cours: 'de l\'installation' },
    { id: 'gemma', cat: 'Informatique', ico: '🌍', nom: 'Traducteur Gemma', sub: 'Traducteur vocal hors ligne', src: 'GemmaSteps', fin: 'appareil monté, bravo !', cours: 'du montage' }
  ];

  function projet(id) {
    return PROJETS.filter(function (p) { return p.id === id; })[0];
  }

  // Étapes d'un projet et clé de ses cases cochées. null : rien à cocher.
  function etapesDe(p) {
    if (p.id === 'carport') return { liste: Steps.construire(R), cle: P.nom || 'projet' };
    var m = p.src && window[p.src];
    return m ? { liste: m.construire(), cle: '__' + p.id + '__' } : null;
  }

  function avancement(p) {
    var e = etapesDe(p);
    if (!e) return null;
    var fait = coches[e.cle] || {};
    return { nb: e.liste.filter(function (x) { return fait[x.id]; }).length, total: e.liste.length };
  }

  function rendreEtapesActif() {
    var p = projet(projetActif), src = etapesDe(p);
    // Calculateur sans chantier : l'onglet est masqué (voir appliquerProjetActif).
    if (!src) { $('etapes').innerHTML = ''; return; }
    var etapes = src.liste, cle = src.cle;

    var fait = coches[cle] || {};
    var box = $('etapes');
    box.innerHTML = '';

    // La première étape non faite est dépliée : on reprend là où on en était.
    var courante = etapes.filter(function (e) { return !fait[e.id]; })[0];

    etapes.forEach(function (e, i) {
      var done = !!fait[e.id];
      var card = el('div', 'etape' + (done ? ' done' : '') + (e === courante ? ' open' : ''));

      var head = el('div', 'etape-head');
      head.innerHTML = '<div class="etape-num">' + (done ? '✓' : (i + 1)) + '</div>' +
        '<div class="etape-titre">' + esc(e.titre) + (e.duree ? '<div class="etape-duree">⏱ ' + esc(e.duree) + '</div>' : '') + '</div>' +
        '<button type="button" class="etape-case" role="checkbox" aria-checked="' + done + '" aria-label="Étape faite">' + (done ? '✓' : '') + '</button>';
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
      (nb === etapes.length ? ' — ' + p.fin : ' — coche au fur et à mesure ' + p.cours + '.');
  }

  // Bascule les onglets partagés sur le contenu du projet actif : Projet/
  // Matériaux/Infos gardent leur rôle avec un contenu adapté, tandis que
  // Débit et Plans (n'ont de sens que pour le carport) et Étapes (n'a de
  // sens que pour un chantier à cocher, pas pour le calculateur de dalle)
  // sont carrément masqués de la barre plutôt que d'afficher du vide.
  function appliquerProjetActif() {
    var c = projetActif === 'carport';
    var d = projetActif === 'dalle';

    PROJETS.forEach(function (p) {
      var X = p.id.charAt(0).toUpperCase() + p.id.slice(1);
      ['projet', 'materiaux', 'infos'].forEach(function (onglet) {
        var bloc = $(onglet + X + 'Body');
        if (bloc) bloc.style.display = p.id === projetActif ? '' : 'none';
      });
    });

    $('tabDebit').style.display = c ? '' : 'none';
    $('tabPlans').style.display = c ? '' : 'none';
    $('tabEtapes').style.display = d ? 'none' : '';
    $('etapesTitre').textContent = 'Marche à suivre ' + (projet(projetActif).cours || '');

    if (projetActif === 'metal') rendreMetal();
    if (d) { etatVersFormDalle(); recalculerDalle(); }
    rendreEtapesActif();
  }

  // ------------------------------------------------- budget imprimante métal
  function rendreMetal() {
    var M = window.MetalSteps, perso = M.charger(), box = $('materiauxMetalBody');
    perso.prix = perso.prix || {};

    var html = '<div class="card"><h2>Budget</h2><div id="metalTotaux"></div>' +
      '<label class="check" style="margin-top:12px"><input type="checkbox" id="metalFibre"' + (perso.fibre ? ' checked' : '') +
      '> Ajouter l\'option laser fibre 200 W</label>' +
      '<p class="hint">Saisis tes devis : ton prix remplace celui affiché. Vide le champ pour revenir au prix d\'origine.</p></div>';
    M.GROUPES.forEach(function (g) {
      html += '<details class="card groupe" id="mg_' + g.id + '"><summary><span>' + esc(g.nom) + '</span><b></b></summary>';
      g.lignes.forEach(function (l) {
        var note = l[4] === null ? 'À chiffrer' : l[5] === 'r' ? 'Relevé : ' + l[6] : 'Ordre de grandeur';
        html += '<div class="piece"><div class="piece-txt"><strong>' + esc(l[1]) + '</strong>' +
          (l[2] ? '<div class="note">' + esc(l[2]) + '</div>' : '') +
          '<div class="note src-' + (l[5] || 'x') + '">' + esc(note) + '</div></div>' +
          '<label class="piece-prix"><span>' + l[3] + ' × €</span><input type="number" inputmode="decimal" min="0" step="0.01" data-piece="' + l[0] +
          '" aria-label="Prix unitaire : ' + esc(l[1]) + '" placeholder="' + (l[4] === null ? '?' : l[4]) + '" value="' +
          (typeof perso.prix[l[0]] === 'number' ? perso.prix[l[0]] : '') + '"></label></div>';
      });
      html += '</details>';
    });
    box.innerHTML = html;

    function totaux() {
      var t = M.calculer(perso);
      $('metalTotaux').innerHTML =
        '<div class="devis-ligne"><span>Prix relevés</span><span>' + euros(t.releve) + '</span></div>' +
        '<div class="devis-ligne"><span>Ordres de grandeur</span><span>' + euros(t.estime) + '</span></div>' +
        (t.perso ? '<div class="devis-ligne"><span>Tes prix</span><span>' + euros(t.perso) + '</span></div>' : '') +
        '<div class="devis-total"><span>Total chiffré</span><span>' + euros(t.total) + '</span></div>' +
        (t.aChiffrer ? '<div class="encart attention">⚠️ ' + (t.aChiffrer > 1 ? t.aChiffrer + ' postes à chiffrer ne sont pas comptés' : '1 poste à chiffrer n\'est pas compté') + ' : le vrai coût sera plus élevé.</div>' : '');
      $('metalBudget').textContent = euros(t.total);
      M.GROUPES.forEach(function (g) {
        var r = t.groupes[g.id];
        $('mg_' + g.id).querySelector('summary b').textContent = euros(r.total) + (r.vides ? ' + ' + r.vides + ' à chiffrer' : '');
      });
    }
    box.oninput = function (ev) {
      var id = ev.target.dataset.piece;
      if (id) {
        var v = parseFloat(ev.target.value);
        if (v >= 0) perso.prix[id] = v; else delete perso.prix[id];
      } else if (ev.target.id === 'metalFibre') {
        perso.fibre = ev.target.checked;
      }
      M.sauver(perso);
      totaux();
    };
    totaux();
  }

  // --------------------------------------------------------------- accueil
  function carteProjet(p) {
    var av = p.id === 'pavillon' ? null : avancement(p);
    var b = el('button', 'projet-home');
    b.type = 'button';
    b.innerHTML = '<span class="ph-ico">' + p.ico + '</span><span class="ph-txt"><span class="ph-nom">' + esc(p.nom) + '</span>' +
      '<span class="ph-sub">' + esc(p.sub) + '</span>' +
      (av && av.nb ? '<span class="ph-av"><span class="progress"><div style="width:' + (av.nb / av.total * 100) + '%"></div></span>' + av.nb + ' / ' + av.total + '</span>' : '') +
      '</span><span class="ph-fleche">›</span>';
    b.addEventListener('click', function () {
      if (p.id === 'pavillon') { ouvrirPavillon(); return; }
      ouvrirProjet(p.id);
    });
    return b;
  }

  function rendreAccueil() {
    var box = $('accueilListe'), rep = $('reprendre'), cats = [];
    box.innerHTML = '';
    rep.innerHTML = '';

    // « Reprendre » : le dernier projet ouvert, seulement s'il est commencé.
    var p = projet(projetActif), av = avancement(p);
    if (av && av.nb && av.nb < av.total) {
      var e = etapesDe(p), fait = coches[e.cle] || {};
      var suite = e.liste.filter(function (x) { return !fait[x.id]; })[0];
      var b = el('button', 'reprendre');
      b.type = 'button';
      b.innerHTML = '<span>Reprendre : ' + esc(p.nom) + '</span><b>' + esc(suite.titre) + '</b>';
      b.addEventListener('click', function () { ouvrirProjet(p.id, 'etapes'); });
      rep.appendChild(b);
    }

    PROJETS.forEach(function (x) { if (cats.indexOf(x.cat) < 0) cats.push(x.cat); });
    cats.forEach(function (c) {
      box.appendChild(el('h2', 'cat-accueil', c));
      var l = el('div', 'projets-home');
      PROJETS.forEach(function (x) { if (x.cat === c) l.appendChild(carteProjet(x)); });
      box.appendChild(l);
    });
  }

  // Un projet ouvert ajoute une entrée d'historique : le bouton retour du
  // téléphone ramène à l'accueil au lieu de quitter l'app.
  function ouvrirProjet(id, onglet) {
    choisirProjet(id);
    if (!history.state || !history.state.projet) history.pushState({ projet: id }, '');
    montrerOnglet(onglet || 'projet');
  }

  function ouvrirPavillon() {
    if (!confirm('Charger le modèle Pavillon ? Il remplace les cotes du carport en cours (les carports enregistrés sont gardés).')) return;
    P = Object.assign({}, DEFAUT, PRESET_PAVILLON, { prix: P.prix });
    etatVersForm();
    ouvrirProjet('carport');
    recalculer();
    toast('Pavillon bois chargé — ajuste les cotes à ton terrain.');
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

  function rendreProjets() {
    var liste = charger(K_PROJETS) || [];
    var box = $('projets');
    box.innerHTML = '';

    $('carteCarports').hidden = !liste.length;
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
        ouvrirProjet('carport');
        recalculer();
        toast('Projet « ' + pr.nom + ' » chargé.');
      });
      var del = el('button', null, '🗑');
      del.title = 'Supprimer';
      del.addEventListener('click', function () {
        if (!confirm('Supprimer « ' + pr.nom + ' » ?')) return;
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
    var accueil = nom === 'accueil', p = projet(projetActif);
    document.querySelectorAll('.tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.tab === nom);
      if (t.dataset.tab === nom && t.scrollIntoView) t.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
    document.querySelectorAll('.panel').forEach(function (s) {
      s.classList.toggle('active', s.id === 'tab-' + nom);
    });
    // Sur l'accueil, aucun projet n'est ouvert : les onglets n'ont pas de sens.
    $('tabs').hidden = accueil;
    $('btnRetour').hidden = accueil;
    $('verChip').hidden = !accueil;
    $('titreApp').textContent = accueil ? 'Je Construis' : p.nom;
    $('sousTitre').textContent = accueil ? 'Mes projets à construire, pas à pas' : p.sub;
    if (accueil) { rendreAccueil(); rendreProjets(); }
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
    etatVersForm();

    // Toute modification recalcule : pas de bouton « valider » à oublier.
    document.querySelectorAll('input, select').forEach(function (input) {
      if (input.closest('#prixForm, #materiauxMetalBody, #backupPanel')) return;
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

    // Retour : par l'historique s'il y a une entrée, sinon directement.
    $('btnRetour').addEventListener('click', function () {
      if (history.state && history.state.projet) history.back(); else montrerOnglet('accueil');
    });
    window.addEventListener('popstate', function () { montrerOnglet('accueil'); });

    document.querySelectorAll('#projetDalleBody input').forEach(function (input) {
      input.addEventListener('input', function () {
        formVersEtatDalle();
        recalculerDalle();
      });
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

    $('btnMaj').addEventListener('click', function () {
      var btn = this, st = $('majStatut');
      btn.disabled = true;
      st.textContent = 'Vérification…';
      window.checkAppUpdate().then(function (r) {
        btn.disabled = false;
        st.textContent = !r ? 'Vérification impossible. Vérifie ta connexion, puis réessaie.'
          : r.newer ? 'La version ' + r.latest + ' est disponible.'
          : 'Tu as la dernière version.';
      });
    });

    $('verChip').textContent = 'v' + (window.APP_VERSION || '');
    $('verText').textContent = window.APP_VERSION || '';

    recalculer();
    appliquerProjetActif();
    montrerOnglet('accueil');

    if (window.AutoBackup && AutoBackup.mount) {
      try { AutoBackup.mount($('backupPanel')); } catch (e) {}
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
