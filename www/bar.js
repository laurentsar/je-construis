/*
 * bar.js — neuvième projet : un bar d'extérieur en bois.
 *
 * Idée venue d'une publicité montrant une planche de bars de jardin (comptoir
 * simple, bar avec étagère arrière, bar pergola) avec leur liste de
 * matériaux en pouces. Rien n'en est repris tel quel : les cotes, sections et
 * quantités sont recalculées ici en métrique, avec les sections du commerce
 * français, à partir de trois modèles génériques.
 *
 * Même principe que le carport : un état `B` (les cotes) → `calculer(B)` →
 * matériaux, débit de coupe, plans SVG et marche à suivre, tous issus du même
 * calcul. Les règles sont celles de la menuiserie de jardin courante :
 *   - un plateau en planches de 27 mm demande un appui tous les 60 cm ;
 *   - un poteau tous les 1,5 m au plus par rangée ;
 *   - 5 mm de jeu entre lames (le bois bouge dehors) ;
 *   - visserie inox : la visserie zinguée fait des coulures noires.
 */
(function (global) {
  'use strict';

  var MODELES = {
    comptoir: { nom: 'Comptoir simple', note: 'Un comptoir habillé sur trois faces, ouvert côté service, avec étagère basse.' },
    arriere: { nom: 'Comptoir + étagère haute', note: 'Les poteaux arrière montent pour porter deux tablettes à bouteilles et verres au-dessus du comptoir.' },
    pergola: { nom: 'Bar pergola', note: 'Les quatre poteaux d\'angle montent pour porter une petite pergola (sablières + chevrons) au-dessus du comptoir.' }
  };

  var ESSENCES = {
    douglas: { nom: 'Douglas (classe 3, sans traitement)', coef: 1 },
    pin: { nom: 'Pin traité autoclave (classe 4)', coef: 0.85 },
    meleze: { nom: 'Mélèze (classe 3)', coef: 1.3 }
  };

  // Sections en mm, prix indicatif en € par mètre linéaire (douglas).
  var SECTIONS = {
    p70: { s: '70 × 70', role: 'Poteaux', prix: 4.5, l: 0.07 },
    p90: { s: '90 × 90', role: 'Poteaux', prix: 7.5, l: 0.09 },
    t45x70: { s: '45 × 70', role: 'Lisses et traverses', prix: 2.5, l: 0.07 },
    s45x145: { s: '45 × 145', role: 'Sablières de pergola', prix: 5.5, l: 0.145 },
    c45x95: { s: '45 × 95', role: 'Chevrons de pergola', prix: 3.5, l: 0.095 },
    pl27x145: { s: '27 × 145', role: 'Plateau, étagères et tablettes', prix: 4, l: 0.145 },
    b21x120: { s: '21 × 120', role: 'Lames d\'habillage', prix: 2.2, l: 0.12 },
    ta27x45: { s: '27 × 45', role: 'Tasseaux', prix: 1.2, l: 0.045 }
  };
  var STOCK = [2.4, 3, 4, 5];
  var TRAIT = 0.003;

  var DEFAUT = {
    modele: 'arriere',
    longueur: 1.8, profondeur: 0.6, hauteur: 1.05, hauteurHaute: 2.0,
    niveaux: 1, facade: 'verticale', repose: true, essence: 'douglas'
  };

  function arr(x, n) { var p = Math.pow(10, n === undefined ? 2 : n); return Math.round(x * p) / p; }
  function borne(x, a, b, d) { x = +x; if (!isFinite(x)) return d; return Math.min(b, Math.max(a, x)); }

  // First-fit decreasing, comme le débit du carport.
  function debiter(pieces, barre) {
    var barres = [];
    pieces.slice().sort(function (a, b) { return b - a; }).forEach(function (p) {
      for (var i = 0; i < barres.length; i++) {
        var besoin = p + (barres[i].pieces.length ? TRAIT : 0);
        if (barres[i].reste >= besoin - 1e-4) { barres[i].pieces.push(p); barres[i].reste -= besoin; return; }
      }
      barres.push({ pieces: [p], reste: barre - p });
    });
    return barres;
  }

  // Essaie chaque longueur du commerce et garde celle qui fait acheter le
  // moins de bois (à égalité : le moins de barres à transporter). Une fois
  // les barres remplies, chacune est ramenée à la plus courte longueur du
  // commerce qui contient encore ses coupes : la dernière barre, souvent à
  // moitié vide, devient ainsi une 2,4 m plutôt qu'une 4 m.
  function meilleurDebit(pieces) {
    var max = Math.max.apply(null, pieces), best = null;
    STOCK.forEach(function (L) {
      if (L < max - 1e-4) return;
      var b = debiter(pieces, L);
      b.forEach(function (x) {
        var utile = L - x.reste;
        for (var i = 0; i < STOCK.length; i++) {
          if (STOCK[i] >= utile - 1e-4) { x.longueur = STOCK[i]; x.reste = STOCK[i] - utile; break; }
        }
      });
      var total = b.reduce(function (s2, x) { return s2 + x.longueur; }, 0);
      if (!best || total < best.total - 1e-6 || (Math.abs(total - best.total) < 1e-6 && b.length < best.barres.length)) {
        best = { barre: L, barres: b, total: total };
      }
    });
    return best;
  }

  // « 5 × 4 m + 1 × 2,4 m », de la plus longue à la plus courte.
  function commande(barres) {
    var nb = {};
    barres.forEach(function (b) { nb[b.longueur] = (nb[b.longueur] || 0) + 1; });
    return Object.keys(nb).map(Number).sort(function (a, b) { return b - a; }).map(function (l) {
      return nb[l] + ' × ' + String(l).replace('.', ',') + ' m';
    }).join(' + ');
  }

  function calculer(entree) {
    var B = Object.assign({}, DEFAUT, entree || {});
    if (!MODELES[B.modele]) B.modele = 'comptoir';
    if (!ESSENCES[B.essence]) B.essence = 'douglas';
    var L = borne(B.longueur, 1, 4, 1.8);
    var P = borne(B.profondeur, 0.4, 0.9, 0.6);
    var H = borne(B.hauteur, 0.8, 1.2, 1.05);
    var HH = borne(B.hauteurHaute, H + 0.5, 2.6, B.modele === 'pergola' ? 2.3 : 2.0);
    var niveaux = Math.round(borne(B.niveaux, 0, 2, 1));
    var m = B.modele, pergola = m === 'pergola', arriere = m === 'arriere';
    var alertes = [];

    var secPoteau = pergola ? 'p90' : 'p70';
    var pc = SECTIONS[secPoteau].l;
    var ep = 0.027;                                  // épaisseur du plateau
    var hPot = arr(H - ep, 3);                       // poteau sous plateau
    var nbParRangee = Math.max(2, Math.ceil((L - 1e-3) / 1.5) + 1);
    var nbTravHaut = Math.max(nbParRangee, Math.ceil((L - 1e-3) / 0.6) + 1);
    var entraxePot = arr((L - pc) / (nbParRangee - 1), 2);
    var debordHaut = 0.3;                            // débord de pergola

    var pieces = [];   // { cle, nom, sec, long, nb }
    function ajoute(cle, nom, sec, long, nb) { if (nb > 0 && long > 0) pieces.push({ cle: cle, nom: nom, sec: sec, long: arr(long, 3), nb: nb }); }

    // --- ossature ---
    var hautsAvant = 0, hautsArriere = 0;
    if (pergola) { hautsAvant = 2; hautsArriere = 2; }
    if (arriere) { hautsArriere = 2; }
    ajoute('pot_haut', 'Poteaux hauts (angles)', secPoteau, HH, hautsAvant + hautsArriere);
    ajoute('pot', 'Poteaux de comptoir', secPoteau, hPot, nbParRangee * 2 - hautsAvant - hautsArriere);
    ajoute('lisse', 'Lisses haute et basse (façade et arrière)', 't45x70', L, 4);
    ajoute('trav_haut', 'Traverses sous plateau (tous les 60 cm max)', 't45x70', P - 0.09, nbTravHaut);
    ajoute('trav_bas', 'Traverses basses (portent l\'étagère)', 't45x70', P - 0.09, nbParRangee);
    if (niveaux === 2) ajoute('trav_mi', 'Traverses de l\'étagère intermédiaire', 't45x70', P - 0.09, nbParRangee);

    // --- plateau : 5 cm de débord tout autour ---
    var plateauL = L + 0.1, plateauP = P + 0.1;
    var nbPlateau = Math.ceil((plateauP + 0.005) / 0.15);
    ajoute('plateau', 'Planches du plateau (dans la longueur)', 'pl27x145', plateauL, nbPlateau);

    // --- étagères basses (à l'intérieur, côté service) ---
    var nbEtag = Math.ceil((P - 0.09) / 0.15);
    if (niveaux >= 1) ajoute('etag', 'Planches d\'étagère intérieure', 'pl27x145', L - 2 * pc, nbEtag * niveaux);

    // --- habillage façade + deux côtés (arrière ouvert pour le service) ---
    var hb = arr(H - ep - 0.02, 3);   // 2 cm au-dessus du sol : pas de remontée d'eau
    if (B.facade === 'horizontale') {
      var rangs = Math.ceil(hb / 0.125);
      ajoute('bard_f', 'Lames d\'habillage horizontales — façade', 'b21x120', L + 0.042, rangs);
      ajoute('bard_c', 'Lames d\'habillage horizontales — côtés', 'b21x120', P + 0.021, rangs * 2);
    } else {
      ajoute('bard_f', 'Lames d\'habillage verticales — façade', 'b21x120', hb, Math.ceil((L + 0.042) / 0.125));
      ajoute('bard_c', 'Lames d\'habillage verticales — côtés', 'b21x120', hb, Math.ceil((P + 0.021) / 0.125) * 2);
    }

    // --- repose-pieds devant la façade ---
    if (B.repose) {
      ajoute('repose', 'Repose-pieds (façade)', 't45x70', L, 1);
      ajoute('repose_sup', 'Supports de repose-pieds', 't45x70', 0.3, nbParRangee);
    }

    // --- étagère haute arrière ---
    if (arriere) {
      ajoute('tab_haut', 'Tablettes hautes (bouteilles, verres)', 'pl27x145', L - 2 * pc, 2);
      ajoute('tass', 'Tasseaux sous tablettes', 'ta27x45', 0.14, 2 * 2);
      ajoute('lisse_haut', 'Lisse de tête (relie les poteaux hauts)', 't45x70', L, 1);
      if (L > 2.2) alertes.push('Au-delà de 2,2 m, une tablette de 27 mm fléchit sous les bouteilles : ajoute un montant 45 × 70 au milieu, vissé sur la lisse de tête et le plateau.');
    }

    // --- pergola ---
    if (pergola) {
      var lSab = L + 2 * debordHaut, lChev = P + 2 * debordHaut;
      var nbChev = Math.ceil((lSab - 0.045) / 0.4) + 1;
      ajoute('sab', 'Sablières (sur les poteaux, dans la longueur)', 's45x145', lSab, 2);
      ajoute('chev', 'Chevrons (tous les 40 cm)', 'c45x95', lChev, nbChev);
      ajoute('jdf', 'Jambes de force à 45°', 't45x70', 0.5, 4);
      if (L > 3) alertes.push('Avec plus de 3 m entre poteaux hauts, une sablière 45 × 145 commence à fléchir : passe en 2 × 45 × 145 moisées ou ajoute un poteau haut au milieu.');
    }

    if (P < 0.5) alertes.push('Moins de 50 cm de profondeur : le comptoir sera étroit pour poser verres et planches à découper ; 60 cm est un bon standard.');
    if (H < 0.95) alertes.push('En dessous de 95 cm, c\'est une hauteur de table plutôt que de bar : prévois des chaises plutôt que des tabourets hauts.');

    // --- totaux par section + débit ---
    var parSec = {};
    pieces.forEach(function (p) {
      (parSec[p.sec] = parSec[p.sec] || []);
      for (var i = 0; i < p.nb; i++) parSec[p.sec].push(p.long);
    });
    var coef = ESSENCES[B.essence].coef;
    var debit = [], bois = 0, mlTotal = 0;
    Object.keys(SECTIONS).forEach(function (k) {
      if (!parSec[k]) return;
      var d = meilleurDebit(parSec[k]);
      var cout = d.total * SECTIONS[k].prix * coef;
      bois += cout; mlTotal += d.total;
      debit.push({
        sec: k, section: SECTIONS[k].s + ' mm', role: SECTIONS[k].role, nbPieces: parSec[k].length,
        barre: d.barre, nbBarres: d.barres.length, achat: arr(d.total, 1), commande: commande(d.barres),
        chute: arr(d.barres.reduce(function (s, b) { return s + b.reste; }, 0), 2),
        detail: d.barres.map(function (b) { return { longueur: b.longueur, coupes: b.pieces.map(function (x) { return arr(x, 3); }), chute: arr(b.reste, 3) }; }),
        cout: cout
      });
    });

    // --- quincaillerie & finition ---
    var nbPotTotal = nbParRangee * 2;
    var assemblages = 4 * 2 + nbTravHaut * 2 + nbParRangee * 2 + (niveaux === 2 ? nbParRangee * 2 : 0) +
      (B.repose ? nbParRangee * 2 : 0) + (arriere ? 3 : 0) + (pergola ? 4 + nbChev * 2 + 8 : 0);
    var visStruct = assemblages * 2;
    var lamesVis = 0;
    pieces.forEach(function (p) {
      if (p.cle === 'plateau') lamesVis += p.nb * nbTravHaut * 2;
      else if (p.cle === 'etag') lamesVis += p.nb * nbParRangee * 2;
      else if (p.cle === 'bard_f' || p.cle === 'bard_c') lamesVis += p.nb * (B.facade === 'horizontale' ? (p.cle === 'bard_f' ? nbParRangee : 2) : 2) * 2;
      else if (p.cle === 'tab_haut') lamesVis += p.nb * 4;
    });
    var surface = pieces.reduce(function (s, p) { return s + p.nb * p.long * SECTIONS[p.sec].l * 2.4; }, 0);
    var litres = Math.ceil(surface * 2 / 8 * 2) / 2;   // 2 couches, ~8 m²/L, au demi-litre
    var boites = function (n, par) { return Math.max(1, Math.ceil(n * 1.1 / par)); };

    var quinc = [
      { nom: 'Vis inox A2 6 × 80 (ossature)', qte: boites(visStruct, 100) + ' boîte(s) de 100', note: '≈ ' + visStruct + ' vis, 2 par assemblage, avant-trou dans les bouts', cout: boites(visStruct, 100) * 18 },
      { nom: 'Vis inox A2 5 × 50 (plateau, lames, tablettes)', qte: boites(lamesVis, 200) + ' boîte(s) de 200', note: '≈ ' + lamesVis + ' vis, 2 par appui', cout: boites(lamesVis, 200) * 20 },
      pergola
        ? { nom: 'Platines à visser ou pieds de poteau à sceller', qte: '4 + ' + (nbPotTotal - 4) + ' patins', note: 'Les 4 poteaux hauts doivent être ancrés (dalle, plots béton) : la pergola prend le vent', cout: 4 * 14 + (nbPotTotal - 4) * 3 }
        : { nom: 'Patins ou vérins réglables', qte: nbPotTotal + ' pièces', note: 'Isolent les poteaux du sol et rattrapent les défauts de la terrasse', cout: nbPotTotal * 3 },
      { nom: 'Huile ou saturateur bois extérieur', qte: litres + ' L', note: '2 couches sur ≈ ' + arr(surface, 1) + ' m² ; le plateau mérite une 3ᵉ couche', cout: litres * 16 }
    ];
    if (arriere) quinc.push({ nom: 'Équerres inox 60 mm', qte: '4 pièces', note: 'Lisse de tête sur poteaux hauts', cout: 8 });
    if (pergola) quinc.push({ nom: 'Équerres de chevron inox', qte: (nbChev * 2) + ' pièces', note: 'Une de chaque côté, sur chaque sablière', cout: nbChev * 2 * 1.2 });
    var coutQuinc = quinc.reduce(function (s, q) { return s + q.cout; }, 0);

    return {
      entree: B,
      dims: { L: L, P: P, H: H, HH: HH, pc: pc, hPot: hPot, ep: ep, hb: hb, nbParRangee: nbParRangee, entraxePot: entraxePot,
        nbTravHaut: nbTravHaut, plateauL: plateauL, plateauP: plateauP, niveaux: niveaux, debordHaut: debordHaut,
        nbChev: pergola ? nbChev : 0, modele: m },
      pieces: pieces,
      debit: debit,
      quinc: quinc,
      mlBois: arr(mlTotal, 1),
      nbPieces: pieces.reduce(function (s, p) { return s + p.nb; }, 0),
      budget: { bois: Math.round(bois), quinc: Math.round(coutQuinc), total: Math.round(bois + coutQuinc) },
      alertes: alertes,
      sections: SECTIONS
    };
  }

  // ---------------------------------------------------------------- plans SVG
  var C_BOIS = '#d9a05b', C_SOMBRE = '#a9743a', C_CLAIR = '#e8bd83', C_COTE = '#8fa3bd', C_TXT = '#dbe4f0', C_SOL = '#2c3e50';
  function n1(x) { return Math.round(x * 10) / 10; }
  function rect(x, y, w, h, f) {
    return '<rect x="' + n1(x) + '" y="' + n1(y) + '" width="' + n1(Math.max(w, 0.5)) + '" height="' + n1(Math.max(h, 0.5)) +
      '" fill="' + (f || C_BOIS) + '" stroke="' + C_SOMBRE + '" stroke-width="1"/>';
  }
  function ligne(x1, y1, x2, y2, col, w, dash) {
    return '<line x1="' + n1(x1) + '" y1="' + n1(y1) + '" x2="' + n1(x2) + '" y2="' + n1(y2) + '" stroke="' + (col || C_COTE) +
      '" stroke-width="' + (w || 1) + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';
  }
  function texte(x, y, t, anchor, rot) {
    return '<text x="' + n1(x) + '" y="' + n1(y) + '" fill="' + C_TXT + '" font-size="11" text-anchor="' + (anchor || 'middle') + '"' +
      (rot ? ' transform="rotate(-90 ' + n1(x) + ' ' + n1(y) + ')"' : '') + '>' + t + '</text>';
  }
  function cm(x) { return Math.round(x * 100) + ' cm'; }
  function coteH(x1, x2, y, t) {
    return ligne(x1, y, x2, y) + ligne(x1, y - 4, x1, y + 4) + ligne(x2, y - 4, x2, y + 4) + texte((x1 + x2) / 2, y - 4, t);
  }
  function coteV(x, y1, y2, t) {
    return ligne(x, y1, x, y2) + ligne(x - 4, y1, x + 4, y1) + ligne(x - 4, y2, x + 4, y2) + texte(x - 5, (y1 + y2) / 2, t, 'middle', true);
  }
  function svg(w, h, titre, corps) {
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + titre + '">' +
      '<text x="8" y="16" fill="' + C_TXT + '" font-size="12" font-weight="700">' + titre + '</text>' + corps + '</svg>';
  }

  function vueFace(r) {
    var d = r.dims, W = 360, Hs = 300, marge = 46;
    var portee = Math.max(d.L + (d.modele === 'pergola' ? 2 * d.debordHaut : 0.1), 1);
    var haut = d.modele === 'comptoir' ? d.H : d.HH + (d.modele === 'pergola' ? 0.145 : 0);
    var k = Math.min((W - 2 * marge) / portee, (Hs - 70) / haut);
    var x0 = (W - d.L * k) / 2, sol = Hs - 26;
    function X(m) { return x0 + m * k; } function Y(m) { return sol - m * k; }
    var s = ligne(10, sol, W - 10, sol, C_SOL, 3);

    // poteaux (vue de face : rangée avant ; poteaux hauts arrière en retrait, plus clairs)
    for (var i = 0; i < d.nbParRangee; i++) {
      var px = i * d.entraxePot;
      var angle = i === 0 || i === d.nbParRangee - 1;
      var hp = (angle && d.modele !== 'comptoir') ? d.HH : d.hPot;
      s += rect(X(px), Y(hp), d.pc * k, hp * k, angle && d.modele === 'arriere' ? C_CLAIR : C_BOIS);
    }
    // habillage
    if (r.entree.facade === 'horizontale') {
      for (var y = 0.02; y < d.hb - 0.01; y += 0.125) s += rect(X(-0.045), Y(y + 0.12), (d.L + 0.09) * k, 0.12 * k, C_CLAIR);
    } else {
      for (var x = -0.045; x < d.L + 0.04; x += 0.125) s += rect(X(x), Y(0.02 + d.hb), Math.min(0.12, d.L + 0.045 - x) * k, d.hb * k, C_CLAIR);
    }
    // plateau
    s += rect(X(-0.05), Y(d.H), d.plateauL * k, d.ep * k * 1.6, C_SOMBRE);
    // repose-pieds
    if (r.entree.repose) s += rect(X(0), Y(0.3), d.L * k, 0.07 * k, C_BOIS);
    // étagère haute
    if (d.modele === 'arriere') {
      [d.H + 0.35, d.H + 0.7].forEach(function (h) { s += rect(X(d.pc), Y(h), (d.L - 2 * d.pc) * k, 0.03 * k * 1.5, C_SOMBRE); });
      s += rect(X(0), Y(d.HH), d.L * k, 0.07 * k, C_BOIS);
    }
    // pergola
    if (d.modele === 'pergola') {
      s += rect(X(-d.debordHaut), Y(d.HH + 0.145), (d.L + 2 * d.debordHaut) * k, 0.145 * k, C_BOIS);
      for (var c = 0; c < d.nbChev; c++) {
        var cx = -d.debordHaut + c * (d.L + 2 * d.debordHaut - 0.045) / (d.nbChev - 1);
        s += rect(X(cx), Y(d.HH + 0.145 + 0.095), 0.045 * k, 0.095 * k, C_SOMBRE);
      }
      s += ligne(X(d.pc), Y(d.HH - 0.35), X(d.pc + 0.35), Y(d.HH), C_SOMBRE, 4);
      s += ligne(X(d.L - d.pc), Y(d.HH - 0.35), X(d.L - d.pc - 0.35), Y(d.HH), C_SOMBRE, 4);
    }
    s += coteH(X(0), X(d.L), sol + 16, cm(d.L) + ' (ossature)');
    s += coteV(X(-0.05) - 14, Y(0), Y(d.H), cm(d.H));
    if (d.modele !== 'comptoir') s += coteV(X(d.L) + 22, Y(0), Y(d.HH), cm(d.HH));
    return svg(W, Hs, 'Vue de face', s);
  }

  function vueCote(r) {
    var d = r.dims, W = 360, Hs = 300, marge = 70;
    var portee = d.P + (d.modele === 'pergola' ? 2 * d.debordHaut : 0.1);
    var haut = d.modele === 'comptoir' ? d.H : d.HH + (d.modele === 'pergola' ? 0.24 : 0);
    var k = Math.min((W - 2 * marge) / portee, (Hs - 70) / haut);
    var x0 = (W - d.P * k) / 2, sol = Hs - 26;
    function X(m) { return x0 + m * k; } function Y(m) { return sol - m * k; }
    var s = ligne(10, sol, W - 10, sol, C_SOL, 3);
    var hAv = d.modele === 'pergola' ? d.HH : d.hPot;
    var hAr = d.modele === 'comptoir' ? d.hPot : d.HH;
    s += rect(X(0), Y(hAv), d.pc * k, hAv * k);
    s += rect(X(d.P - d.pc), Y(hAr), d.pc * k, hAr * k);
    // traverses haute / basse et étagères
    s += rect(X(0.045), Y(d.hPot), (d.P - 0.09) * k, 0.07 * k, C_CLAIR);
    s += rect(X(0.045), Y(0.15), (d.P - 0.09) * k, 0.07 * k, C_CLAIR);
    if (d.niveaux >= 1) s += rect(X(0.045), Y(0.22 + 0.027), (d.P - 0.09) * k, 0.027 * k * 1.5, C_SOMBRE);
    if (d.niveaux === 2) {
      var mi = (d.hPot + 0.22) / 2;
      s += rect(X(0.045), Y(mi), (d.P - 0.09) * k, 0.07 * k, C_CLAIR);
      s += rect(X(0.045), Y(mi + 0.027), (d.P - 0.09) * k, 0.027 * k * 1.5, C_SOMBRE);
    }
    s += rect(X(-0.05), Y(d.H), d.plateauP * k, d.ep * k * 1.6, C_SOMBRE);
    if (r.entree.repose) s += rect(X(-0.07), Y(0.3), 0.045 * k, 0.07 * k, C_BOIS);
    if (d.modele === 'arriere') {
      [d.H + 0.35, d.H + 0.7].forEach(function (h) { s += rect(X(d.P - d.pc - 0.145), Y(h), 0.145 * k, 0.04 * k, C_SOMBRE); });
    }
    if (d.modele === 'pergola') {
      s += rect(X(0), Y(d.HH + 0.145), 0.045 * k, 0.145 * k);
      s += rect(X(d.P - 0.045), Y(d.HH + 0.145), 0.045 * k, 0.145 * k);
      s += rect(X(-d.debordHaut), Y(d.HH + 0.24), (d.P + 2 * d.debordHaut) * k, 0.095 * k, C_SOMBRE);
    }
    s += texte(X(-0.05) - 8, sol + 18, '← façade', 'end');
    s += texte(X(d.P) + 8, sol + 18, 'service →', 'start');
    s += coteH(X(0), X(d.P), sol + 16, cm(d.P));
    s += coteV(X(d.P) + 70, Y(0), Y(d.H), cm(d.H));
    return svg(W, Hs, 'Vue de côté', s);
  }

  function vueDessus(r) {
    var d = r.dims, W = 360, Hs = 220, marge = 40;
    var k = Math.min((W - 2 * marge) / d.L, (Hs - 70) / d.P);
    var x0 = (W - d.L * k) / 2, y0 = 40;
    function X(m) { return x0 + m * k; } function Y(m) { return y0 + m * k; }
    var s = '';
    s += rect(X(0), Y(0), d.L * k, 0.045 * k, C_CLAIR);
    s += rect(X(0), Y(d.P - 0.045), d.L * k, 0.045 * k, C_CLAIR);
    for (var t = 0; t < d.nbTravHaut; t++) {
      var tx = t * (d.L - 0.045) / (d.nbTravHaut - 1);
      s += rect(X(tx), Y(0.045), 0.045 * k, (d.P - 0.09) * k, C_SOMBRE);
    }
    for (var i = 0; i < d.nbParRangee; i++) {
      var px = i * d.entraxePot;
      s += rect(X(px), Y(0), d.pc * k, d.pc * k, C_BOIS);
      s += rect(X(px), Y(d.P - d.pc), d.pc * k, d.pc * k, C_BOIS);
    }
    s += texte(X(d.L / 2), Y(d.P) + 30, 'traverses tous les ' + Math.round((d.L - 0.045) / (d.nbTravHaut - 1) * 100) + ' cm · poteaux tous les ' + Math.round(d.entraxePot * 100) + ' cm');
    s += coteH(X(0), X(d.L), Y(0) - 8, cm(d.L));
    s += coteV(X(0) - 12, Y(0), Y(d.P), cm(d.P));
    return svg(W, Hs, 'Ossature vue de dessus (sans plateau)', s);
  }

  function plans(r) { return [vueFace(r), vueCote(r), vueDessus(r)]; }

  // ---------------------------------------------------------------- étapes
  function etapes(r) {
    var d = r.dims, B = r.entree, m = d.modele;
    var e = [
      {
        id: 'b_achat', titre: 'Commander le bois et la visserie', duree: '1 passage en négoce',
        outils: ['Liste Matériaux', 'Onglet Débit'],
        details: [
          'Demande des barres de la longueur indiquée dans l\'onglet Débit : c\'est celle qui laisse le moins de chutes.',
          'Choisis du bois raboté (4 faces) pour le plateau et les lames : on va s\'y appuyer les coudes.',
          'Visserie inox A2 uniquement : le zingué tache le bois en noir en quelques mois dehors.',
          'Laisse le bois 48 h à plat, à l\'ombre, sur l\'emplacement du chantier : il se met à l\'humidité ambiante.'
        ],
        astuce: 'Pour un bois classe 3 comme le douglas ou le mélèze, choisis des pièces sans aubier (la partie claire) : c\'est le cœur qui résiste dehors.'
      },
      {
        id: 'b_debit', titre: 'Débiter toutes les pièces', duree: '1 à 2 h',
        outils: ['Scie à onglet ou scie circulaire + guide', 'Mètre, équerre, crayon'],
        details: [
          'Suis le dessin de chaque barre dans l\'onglet Débit, en commençant par les plus longues pièces.',
          'Repère chaque pièce au crayon (P1, L1, T1…) au fur et à mesure.',
          'Ponce légèrement les arêtes du plateau et des lames (grain 120) : c\'est plus agréable et la finition accroche mieux.',
          'Passe une première couche d\'huile sur les bouts coupés dès maintenant : ce sont eux qui boivent l\'eau.'
        ]
      },
      {
        id: 'b_cadres', titre: 'Assembler les deux cadres façade et arrière', duree: '1 h 30',
        outils: ['Visseuse', 'Foret 4 mm', 'Serre-joints', 'Équerre'],
        details: [
          'À plat au sol : ' + d.nbParRangee + ' poteaux par rangée, entraxe ' + Math.round(d.entraxePot * 100) + ' cm, une lisse en haut (affleurant le haut des poteaux de comptoir) et une en bas à 15 cm du sol.',
          'Pré-perce chaque trou (4 mm) à plus de 3 cm des bouts : sinon le bois fend.',
          'Contrôle l\'équerrage en mesurant les deux diagonales : elles doivent être égales à 2 mm près.'
        ].concat(m === 'comptoir' ? [] : ['Les poteaux d\'angle ' + (m === 'pergola' ? 'des deux cadres' : 'du cadre arrière') + ' montent à ' + Math.round(d.HH * 100) + ' cm : assemble ce cadre avec eux dès maintenant.'])
      },
      {
        id: 'b_relier', titre: 'Relier les cadres par les traverses', duree: '1 h',
        outils: ['Visseuse', 'Niveau', 'Un aide'],
        details: [
          'Redresse les deux cadres et relie-les par les ' + d.nbTravHaut + ' traverses hautes (une tous les 60 cm au plus : elles portent le plateau).',
          'Pose ensuite les ' + d.nbParRangee + ' traverses basses' + (d.niveaux === 2 ? ' et les traverses de l\'étagère intermédiaire' : '') + '.',
          'Mets de niveau dans les deux sens, en calant sous les patins si la terrasse penche.'
        ],
        attention: 'Ne visse pas le plateau tant que l\'ossature n\'est pas d\'équerre et de niveau : on ne rattrape plus rien après.'
      }
    ];
    if (m === 'pergola') {
      e.push({
        id: 'b_ancrage', titre: 'Ancrer les quatre poteaux hauts', duree: '1 h (+ séchage si scellement)',
        outils: ['Perforateur', 'Chevilles ou tiges filetées + scellement chimique'],
        details: [
          'Une pergola prend le vent comme une voile : les quatre poteaux hauts doivent être fixés au sol (platines vissées sur dalle, ou pieds de poteau sur plots béton).',
          'Sur une terrasse bois, visse les platines dans les lambourdes, jamais dans les seules lames.',
          'Contrôle l\'aplomb de chaque poteau haut au niveau sur deux faces.'
        ],
        attention: 'Non ancré, un bar pergola peut basculer au premier coup de vent : ne saute pas cette étape.'
      });
    }
    e.push({
      id: 'b_plateau', titre: 'Poser le plateau', duree: '1 h',
      outils: ['Visseuse', 'Cales de 5 mm', 'Fraise à noyer'],
      details: [
        r.pieces.filter(function (p) { return p.cle === 'plateau'; })[0].nb + ' planches dans la longueur, 5 cm de débord tout autour, 5 mm de jeu entre chaque (des cales aident).',
        '2 vis par planche et par traverse, têtes fraisées légèrement sous la surface.',
        'Commence par la planche côté façade, bien droite : c\'est celle qu\'on voit.'
      ],
      astuce: 'Le jeu de 5 mm laisse l\'eau s\'écouler : un plateau jointif garde des flaques et pourrit par les chants.'
    });
    e.push({
      id: 'b_habillage', titre: 'Habiller la façade et les côtés', duree: '1 h 30 à 2 h',
      outils: ['Visseuse', 'Cale de 5 mm', 'Niveau'],
      details: (B.facade === 'horizontale'
        ? ['Lames horizontales : commence en bas, à 2 cm du sol, et monte en gardant 5 mm entre lames.', 'Chaque lame est vissée sur chaque poteau qu\'elle croise.']
        : ['Lames verticales : vissées sur la lisse haute et la lisse basse, 2 cm au-dessus du sol.', 'Commence par un angle, vérifie l\'aplomb toutes les 4 ou 5 lames.']
      ).concat(['Le côté service (arrière) reste ouvert pour accéder aux étagères.']),
      astuce: 'Une lame de bois de récupération ou de palette en façade donne le même style que les bars « palette », sans la fragilité des palettes entières.'
    });
    if (d.niveaux >= 1) {
      e.push({
        id: 'b_etag', titre: 'Poser les étagères intérieures', duree: '30 min',
        outils: ['Visseuse'],
        details: ['Les planches reposent sur les traverses basses' + (d.niveaux === 2 ? ' et intermédiaires' : '') + ', avec 5 mm de jeu.', 'Une étagère basse à 25 cm du sol garde caisses et bouteilles au sec.']
      });
    }
    if (B.repose) {
      e.push({
        id: 'b_repose', titre: 'Fixer le repose-pieds', duree: '30 min',
        outils: ['Visseuse'],
        details: ['Un support de 30 cm vissé sur chaque poteau de façade, à travers l\'habillage.', 'La barre repose dessus à 30 cm du sol, 10 à 15 cm devant la façade : c\'est ce qui rend des tabourets hauts confortables.']
      });
    }
    if (m === 'arriere') {
      e.push({
        id: 'b_haute', titre: 'Monter l\'étagère haute', duree: '1 h',
        outils: ['Visseuse', 'Niveau', 'Équerres inox'],
        details: ['Lisse de tête entre les deux poteaux hauts, au sommet, avec une équerre de chaque côté.', 'Deux tablettes à environ 35 et 70 cm au-dessus du comptoir, posées sur des tasseaux vissés aux poteaux.', 'Une baguette de 2 cm vissée sur l\'avant des tablettes empêche les bouteilles de glisser.']
      });
    }
    if (m === 'pergola') {
      e.push({
        id: 'b_pergola', titre: 'Poser sablières, jambes de force et chevrons', duree: '2 h',
        outils: ['Visseuse', 'Escabeau', 'Un aide', 'Équerres de chevron'],
        details: [
          'Sablières de chant sur les poteaux hauts, ' + Math.round(d.debordHaut * 100) + ' cm de débord de chaque côté.',
          'Une jambe de force à 45° à chaque angle : c\'est elle qui empêche la pergola de se déformer en parallélogramme.',
          d.nbChev + ' chevrons de chant tous les 40 cm, fixés par équerre sur chaque sablière.'
        ],
        astuce: 'Une toile d\'ombrage, une canisse ou une guirlande guinguette s\'accroche directement aux chevrons.'
      });
    }
    e.push({
      id: 'b_finition', titre: 'Finition et entretien', duree: '2 h + séchage',
      outils: ['Pinceau ou chiffon', 'Huile ou saturateur extérieur'],
      details: [
        'Deux couches de saturateur sur tout le bar, trois sur le plateau. Laisse sécher 24 h entre couches.',
        'Pour le plateau, une huile compatible contact alimentaire si on y pose directement de la nourriture.',
        'Une couche d\'entretien chaque printemps ; un dessous de verre évite les auréoles.'
      ]
    });
    return e;
  }

  global.Bar = { DEFAUT: DEFAUT, MODELES: MODELES, ESSENCES: ESSENCES, calculer: calculer, plans: plans, etapes: etapes };
})(window);
