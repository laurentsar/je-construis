/*
 * steps_metal.js — imprimante 3D métal OISK (fusion laser sur lit de poudre) :
 * marche à suivre, liste des pièces et budget.
 *
 * Source : https://github.com/Open-Industrial-Starter-Kit/metal-3d-printer
 * (InMachines Ingrassia GmbH). Matériel, CAO et nomenclature : CERN-OHL-W-2.0.
 * Manuel de montage et photos : CC BY-SA 4.0 ; les étapes ci-dessous en sont
 * une adaptation résumée en français, sous la même licence.
 *
 * La nomenclature du projet est « préliminaire » et ne donne AUCUN prix. Ceux
 * d'ici ont été ajoutés le 01/01/2027 :
 *   type 'r' = relevé chez un vendeur (nommé dans src), converti en € TTC ;
 *   type 'e' = ordre de grandeur, non vérifié chez un vendeur ;
 *   prix null = introuvable ou pièce sur mesure : à chiffrer, hors total.
 * Conversions : 0,90 €/$, 1,15 €/£, TVA 20 % ajoutée aux prix HT.
 */
(function (global) {
  'use strict';

  var K = 'jc:prix_metal';

  // [id, pièce, détail, quantité, prix unitaire TTC ou null, type, source]
  var GROUPES = [
    { id: 'laser', nom: 'Laser diode 60 W', lignes: [
      ['k60', 'Module LASER TREE K60', '450 nm, 60 W optiques', 1, 679, 'r', 'eBay.de'],
      ['k60_support', 'Support de tête laser', 'Pièce usinée, d\'après la CAO', 1, null]
    ] },
    { id: 'zA', nom: 'Cylindres et pistons (axes Z et A)', lignes: [
      ['sfu', 'Vis à billes SFU1204 + écrou', '', 2, 37, 'r', 'Phidgets, 40,70 $ hors port et TVA'],
      ['arbre', 'Arbre de guidage 16 mm', '', 4, 15, 'e'],
      ['lmh', 'Douille à billes LMH16UU', '', 4, 8, 'e'],
      ['nema24', 'Moteur NEMA 24 boucle fermée', 'StepperOnline, 5 A, avec codeur', 2, 33, 'r', 'StepperOnline, 36,87 $ hors port et TVA'],
      ['cylindre', 'Cylindre aluminium', 'Usinage sur mesure', 2, null],
      ['piston', 'Piston aluminium + insert PTFE', 'Usinage sur mesure', 2, null]
    ] },
    { id: 'xyb', nom: 'Portique et racleur (axes X, Y et B)', lignes: [
      ['mgn', 'Guidages linéaires MGN12', 'Le lot pour 3 axes ; longueurs non données', 1, 150, 'e'],
      ['moteur', 'Moteur pas à pas', 'Un par axe', 3, 30, 'e'],
      ['racleur', 'Racleur de poudre', 'Course 425 mm, pièce sur mesure', 1, null],
      ['cl57t', 'Pilote boucle fermée CL57T', '', 6, 50, 'r', 'eBay.de']
    ] },
    { id: 'bati', nom: 'Bâti et enceinte', lignes: [
      ['profil', 'Profilé aluminium 30 × 30, rainure 6', 'Au mètre. Longueur non donnée par le projet : 15 m estimés d\'après les cotes', 15, 27.73, 'r', 'RS, le mètre'],
      ['panneaux', 'Panneaux aluminium 3 mm + plaques 10 et 15 mm', 'Découpe sur mesure, avec isolant', 1, null],
      ['hublot', 'Hublot de sécurité laser LS14 DBY', '100 × 200 mm, Edmund Optics', 2, 141, 'r', 'Edmund Optics UK, 102,40 £ HT'],
      ['plateau', 'Plateau de fabrication Ø 96 mm', 'Usinage sur mesure', 1, null],
      ['silicone', 'Feuille silicone thermique', '', 1, 10, 'e'],
      ['joints', 'Joints d\'enceinte et de porte', 'Le lot', 1, 80, 'e'],
      ['porte', 'Charnière et poignée', 'Le lot', 1, 20, 'e'],
      ['visserie', 'Visserie M6 et 8 vis papillon', 'Le lot', 1, 40, 'e']
    ] },
    { id: 'commande', nom: 'Commande et capteurs', lignes: [
      ['carte', 'Carte de contrôle V2 (3 × RP2350B)', 'À faire fabriquer depuis les fichiers, ou à demander à InMachines', 1, null],
      ['o2', 'Capteur d\'oxygène DFRobot SEN0465', '', 1, 95.9, 'r', 'Botland'],
      ['sds', 'Capteur de poussières SDS011', '', 1, 34.95, 'r', 'GoTronic'],
      ['ntc', 'Thermistance NTC 3950', '', 1, 3, 'e'],
      ['fdc', 'Fin de course inductif SN04-P', '', 5, 5, 'e']
    ] },
    { id: 'elec', nom: 'Armoire électrique', lignes: [
      ['rccb', 'Différentiel Siemens 5SV3312-6', '25 A, 30 mA', 1, 166.5, 'r', 'RS, 138,77 € HT'],
      ['mcb', 'Disjoncteur B16 Siemens 5SL6116-6', '', 2, 1.91, 'r', 'Elektromax24'],
      ['ndr', 'Alimentation Mean Well NDR-240-24', 'Trop faible pour 6 pilotes, d\'après le projet lui-même', 1, 207.87, 'r', 'RS'],
      ['hdr', 'Alimentation Mean Well HDR-15-24', 'Circuit d\'arrêt d\'urgence', 1, 22.19, 'r', 'RS'],
      ['eltako', 'Relais Eltako R12-200-24V DC', '', 1, 28.03, 'r', 'Elektromax24'],
      ['elec_div', 'Arrêt d\'urgence, interrupteur, bornes Wago, 2 ventilateurs', 'Le lot', 1, 85, 'e']
    ] },
    { id: 'gaz', nom: 'Azote et vide', lignes: [
      ['n2', 'Générateur d\'azote à membrane Parker Midigas', 'Prix d\'une occasion ; neuf sur devis', 1, 4000, 'r', 'Surplus Solutions, occasion de 2016'],
      ['compresseur', 'Compresseur d\'air', '8 bar minimum', 1, 600, 'e'],
      ['reservoir', 'Réservoir d\'air 90 L, 11 bar', '', 1, 250, 'e'],
      ['vide', 'Pompe à vide sans huile 40 L/min', '', 1, 200, 'e'],
      ['vannes', 'Vannes, filtres et raccords', 'Le lot', 1, 130, 'e']
    ] },
    { id: 'poudre', nom: 'Poudre et protection', lignes: [
      ['p316', 'Poudre inox 316L (au kg)', 'Fût de 10 kg', 10, 90, 'r', 'MakerVerse, 60 à 115 €/kg (indicatif)'],
      ['bofa', 'Extracteur filtrant BOFA AD Access', 'HEPA + charbon actif', 1, 1722.86, 'r', 'esd.equipment, 1 435,72 € HT'],
      ['tente', 'Tente de confinement', 'Modèle non précisé', 1, null],
      ['aspi', 'Aspirateur classe H Metabo ASA 30 H PC', 'Jamais un aspirateur ménager', 1, 354.41, 'r', 'Klium'],
      ['lunettes', 'Lunettes laser adaptées à 450 nm', 'Modèle LS18 cité par le projet', 1, null],
      ['epi', 'Masque complet P3, combinaison, gants, chaussures ESD', 'Le lot', 1, 350, 'e']
    ] },
    { id: 'secu', nom: 'Sécurités prévues, absentes du prototype', lignes: [
      ['sw_porte', 'Interrupteur de porte EN ISO 14119', '', 1, 120, 'e'],
      ['relais_secu', 'Relais de sécurité', '', 1, 200, 'e'],
      ['contacteurs', 'Contacteurs à contacts miroirs', '', 2, 60, 'e'],
      ['secu_div', 'Réarmement, 2e arrêt d\'urgence, manomètre, soupape, étiquettes', 'Le lot', 1, 135, 'e']
    ] },
    { id: 'divers', nom: 'Non détaillé par le projet', lignes: [
      ['divers', 'Courroies, poulies, câbles, connecteurs, tuyaux', 'Le lot', 1, 300, 'e']
    ] },
    { id: 'fibre', nom: 'Option laser fibre 200 W', option: true, lignes: [
      ['raycus', 'Source laser fibre 200 W monomode', 'Raycus RFL-C200A ; prix d\'un modèle voisin', 1, 2457, 'r', 'Made-in-China, 2 730 $, annonce ancienne'],
      ['galvo', 'Tête galvo innoSCAN II-20', '', 1, null],
      ['ftheta', 'Lentille F-theta f = 254 mm, 175 × 175 mm', 'Équivalent Eksma 150-2541', 1, 454, 'r', 'Eksma Optics, 504 $ hors port et TVA'],
      ['expandeur', 'Expanseur de faisceau ×2, 1064 nm', 'Équivalent Edmund Optics', 1, 185, 'r', 'Edmund Optics, 206 $ hors port et TVA'],
      ['galvo_mont', 'Support galvo et câble adaptateur', 'Pièces sur mesure', 1, null]
    ] }
  ];

  function charger() {
    try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; }
  }
  function sauver(v) {
    try { localStorage.setItem(K, JSON.stringify(v)); } catch (e) {}
  }

  // perso : { prix: {id: nombre}, fibre: bool }. Un prix saisi remplace celui
  // d'origine ; un champ vidé y revient.
  function calculer(perso) {
    var t = { releve: 0, estime: 0, perso: 0, aChiffrer: 0, groupes: {} };
    GROUPES.forEach(function (g) {
      var compte = !g.option || !!perso.fibre, somme = 0, vides = 0;
      g.lignes.forEach(function (l) {
        var saisi = perso.prix && typeof perso.prix[l[0]] === 'number';
        var pu = saisi ? perso.prix[l[0]] : l[4];
        if (pu === null) { vides++; if (compte) t.aChiffrer++; return; }
        somme += pu * l[3];
        if (compte) t[saisi ? 'perso' : l[5] === 'r' ? 'releve' : 'estime'] += pu * l[3];
      });
      t.groupes[g.id] = { total: somme, vides: vides };
    });
    t.total = t.releve + t.estime + t.perso;
    return t;
  }

  function construire() {
    return [
      {
        id: 'me_securite', titre: 'Lire les risques avant d\'acheter', duree: '1 soirée',
        outils: ['Dossier ce/ du dépôt'],
        details: [
          'Le projet exclut lui-même l\'usage dans un logement privé : la machine est prévue pour un atelier professionnel ventilé, un FabLab ou un laboratoire.',
          'Laser de classe 4 : un reflet suffit à blesser l\'œil. L\'enceinte, le hublot filtrant et l\'interrupteur de porte sont indispensables.',
          'Poudre 316L très fine (10 à 45 µm), avec nickel et chrome : dangereuse à respirer.',
          'Azote : il chasse l\'oxygène d\'une petite pièce sans odeur ni signe d\'alerte. Prévoir ventilation et détecteur d\'oxygène dans la pièce.'
        ],
        attention: 'C\'est un prototype de recherche, sans marquage CE. Son analyse de risques liste des protections qui ne sont pas encore montées (porte, réarmement, relais de sécurité).'
      },
      {
        id: 'me_pieces', titre: 'Récupérer les plans et chiffrer', duree: 'plusieurs semaines',
        outils: ['CAO STEP / Fusion 360', 'Devis d\'usinage'],
        details: [
          'Télécharge la CAO, la nomenclature et les fichiers de la carte V2 depuis le dépôt GitHub.',
          'Demande des devis pour les pièces sur mesure : cylindres, pistons, racleur, plateau, panneaux, supports.',
          'Reporte les montants dans l\'onglet Matériaux : le total se met à jour.'
        ],
        astuce: 'La nomenclature est préliminaire : courroies, poulies, câbles et raccords n\'y sont pas détaillés.'
      },
      {
        id: 'me_chassis', titre: 'Monter le châssis',
        outils: ['Profilés 30 × 30 et 30 × 60', 'Équerres', 'Écrous en T M6'],
        details: [
          'Travaille sur une surface plane et contrôle les diagonales avant de serrer.',
          'Glisse les écrous en T avant de fermer les profilés.',
          'Encombrement hors tout : 808 × 608 × 1582 mm.',
          'Pose la plaque de la zone d\'impression bien de niveau : elle porte les deux cylindres.'
        ]
      },
      {
        id: 'me_cylindres', titre: 'Assembler les deux cylindres',
        outils: ['Cylindres', 'Pistons', 'Inserts PTFE'],
        images: [
          { src: 'img/metal/cylindre.jpg', alt: 'Assemblage du cylindre avec son piston et sa vis' },
          { src: 'img/metal/cylindres-cao.jpg', alt: 'Cylindres réserve et impression (CAO)' }
        ],
        details: [
          'Un cylindre de fabrication (axe Z, 92 mm) et un cylindre de réserve de poudre (axe A, 102 mm).',
          'L\'insert PTFE fait l\'étanchéité à la poudre : monte-le à sec, sans graisse.',
          'Vérifie à la main que chaque piston coulisse sur toute sa course.'
        ]
      },
      {
        id: 'me_entrainement', titre: 'Monter les entraînements Z et A',
        outils: ['Vis SFU1204', 'Arbres 16 mm', 'Douilles LMH16UU', 'NEMA 24'],
        details: [
          'Le moteur entraîne la vis par courroie, pas en prise directe.',
          'Serre les vis de pression des poulies sur le méplat de l\'arbre.',
          'Fixe les deux ensembles sous la plaque : leur bord doit affleurer, sinon le racleur accroche.',
          'Mesure l\'entraxe sur la plaque avant de serrer (129 mm dans la CAO).'
        ]
      },
      {
        id: 'me_axes', titre: 'Poser les axes Y et X',
        outils: ['Guidages MGN12', 'Courroies', 'Moteurs'],
        images: [{ src: 'img/metal/portique.jpg', alt: 'Portique du prototype' }],
        details: [
          'Axe Y : course 200 mm. Mets-le d\'équerre avant de tendre la courroie.',
          'Axe X : course 400 mm. Tends la courroie avec la tête montée sur le chariot.'
        ]
      },
      {
        id: 'me_racleur', titre: 'Régler le racleur de poudre',
        outils: ['Racleur', 'Jeu de cales'],
        details: [
          'Course de l\'axe B : 425 mm.',
          'Règle la hauteur de lame avec une cale aux deux bouts de la course, pas à l\'œil.',
          'Lame trop basse : elle arrache la couche. Trop haute : la couche est trop épaisse.'
        ]
      },
      {
        id: 'me_laser', titre: 'Fixer la tête laser',
        outils: ['Module K60', 'Support'],
        details: [
          'Monte le module diode sur le chariot X, avec son alimentation 24 V et son signal PWM.',
          'Option fibre : prépare à l\'établi le support galvo, la lentille et l\'expanseur. Ne touche pas les faces traitées.'
        ],
        attention: 'N\'alimente pas le laser tant que l\'enceinte, le hublot, l\'interrupteur de porte et les étiquettes ne sont pas en place.'
      },
      {
        id: 'me_enceinte', titre: 'Fermer l\'enceinte et la porte',
        outils: ['Panneaux 3 mm', 'Joints', 'Hublot LS14', 'Vis M6'],
        details: [
          'Les panneaux retiennent à la fois le laser et l\'azote : joint partout, vis tous les 250 mm maximum.',
          'Étanche chaque passage de câble, sinon l\'oxygène ne descend pas sous 0,5 %.',
          'Serre les 8 vis papillon de la porte par paires opposées.',
          'Ajoute l\'interrupteur de porte de sécurité, absent du prototype.'
        ],
        attention: 'Ne remplace jamais le hublot par du verre ou de l\'acrylique ordinaire. Même le bon hublot n\'arrête que la lumière diffusée, pas un faisceau direct.'
      },
      {
        id: 'me_armoire', titre: 'Câbler l\'armoire électrique',
        outils: ['Différentiel 30 mA', 'Disjoncteurs B16', 'Alimentations 24 V', 'Relais'],
        details: [
          'Ordre côté 230 V : arrivée, différentiel, disjoncteurs, relais général, alimentation 24 V.',
          'Relie à la terre le châssis, les panneaux, la porte et l\'armoire.',
          'Prévois une alimentation séparée pour les 6 pilotes : ils demandent 15 à 24 A, l\'alimentation de 240 W n\'en fournit que 10.',
          'Ajoute un fusible sur le fil 24 V du laser diode : la carte n\'en a qu\'un pour tout.'
        ],
        attention: '230 V : fais réaliser ou contrôler cette partie par un électricien. L\'arrêt d\'urgence du prototype redémarre la machine dès qu\'on le relâche ; remplace-le par un relais de sécurité avec réarmement.'
      },
      {
        id: 'me_carte', titre: 'Installer la carte, les pilotes et les capteurs',
        outils: ['Carte V2', 'CL57T', 'SN04-P', 'SEN0465', 'SDS011'],
        details: [
          'Trois processeurs sur la carte : mouvement, supervision, galvo et laser fibre.',
          'Câble l\'entrée ENA des pilotes, sinon la porte ne peut pas couper les moteurs.',
          'Un fin de course par axe (X, Y, Z, A, B). La prise d\'origine n\'est pas configurée sur le prototype.',
          'Le capteur d\'oxygène demande 5 minutes de chauffe et dure environ 2 ans.'
        ],
        attention: 'Ne ponte jamais la sécurité du laser pour effacer une alarme : retire les cavaliers P5 et P6.'
      },
      {
        id: 'me_gaz', titre: 'Raccorder l\'azote et le vide',
        outils: ['Générateur d\'azote', 'Vannes', 'Filtres', 'Tube 16/12 mm'],
        details: [
          'Arrivée d\'azote avec vanne manuelle et filtre.',
          'La ligne de vide reste fermée ; elle ne sert qu\'à évacuer l\'azote.',
          'Ajoute un manomètre et une soupape d\'entrée d\'air.'
        ],
        attention: 'La pompe peut faire presque le vide complet : l\'enceinte en aluminium de 3 mm n\'est pas conçue pour ça et peut s\'écraser.'
      },
      {
        id: 'me_test', titre: 'Premier démarrage, lasers débranchés',
        outils: ['Multimètre', 'PC'],
        details: [
          'Vérifie le 24 V, l\'état des relais au repos et les trois ports USB.',
          'Déplace chaque axe lentement jusqu\'aux deux bouts : le fin de course doit agir avant la butée.',
          'Teste le racleur sur ses 425 mm, lame dégagée de la plaque.'
        ]
      },
      {
        id: 'me_controle_laser', titre: 'Contrôler la sécurité laser',
        outils: ['Lunettes adaptées à la longueur d\'onde'],
        details: [
          'Contrôle l\'enceinte, le hublot, l\'interrupteur de porte et les étiquettes.',
          'Option fibre : vérifie d\'abord le trajet avec le faisceau pilote rouge, sans émission.'
        ],
        attention: 'Les lunettes pour laser fibre (1080 nm) ne protègent pas du laser bleu à 450 nm. Vérifie la longueur d\'onde inscrite dessus.'
      },
      {
        id: 'me_impression', titre: 'Première pièce', duree: '~6 h pour la pièce de référence',
        outils: ['Poudre 316L', 'Azote', 'Équipement de protection'],
        details: [
          'Enfile combinaison, gants longs et masque complet P3 avant d\'ouvrir la poudre.',
          'Purge jusqu\'à passer sous 0,5 % d\'oxygène avant toute émission laser.',
          'Hauteur de couche validée : 0,075 mm. Les réglages complets sont dans le classeur du dépôt.',
          'Nettoie avec l\'aspirateur classe H réservé à cette poudre, déchets en sacs antistatiques.'
        ]
      }
    ];
  }

  global.MetalSteps = { construire: construire, GROUPES: GROUPES, charger: charger, sauver: sauver, calculer: calculer };
})(typeof window !== 'undefined' ? window : globalThis);
