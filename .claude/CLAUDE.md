# Consignes Claude — dépôt Site BitEye

## Salle de montage (démarche par défaut depuis le 28/12/2026)

Le demandeur dépose ses vidéos brutes dans l'interface « BitEye Montage » et y discute ; Claude monte dans la même timeline. Méthode, adresse et modèle de données : skill `montage-studio`. Un message « [BitEye Montage] … » se traite et se répond dans l'interface. L'équipe ci-dessous reste disponible pour les productions complètes (motion design, premium).

## Demandes de vidéo : l'équipe et l'ordre de passage

Toute demande de vidéo, pub, reel, story, spot, clip ou motion design suit la méthode `.claude/skills/biteye-video-ad/SKILL.md`, avec l'équipe ci-dessous. Les agents 9 à 13 ne sont lancés que si le plan d'efficacité (8) les juge utiles.

| # | Agent | Rôle |
|---|---|---|
| 0 | session principale (coordinateur) | orchestration, arbitrages, questions au demandeur, livraison |
| 1 | `scenario-interview-architect` | narration B2B, ordre et liaison des extraits, ponts entre intervenants, voix off |
| 2 | `audio-studio-analyst` | analyse au dixième de seconde, coupes sur les creux, raccords J/L-cut, room tone, lit musical avec ducking, mastering −14 LUFS |
| 3 | `market-strategy-director` | veille, concepts, copywriting VISION Workspace, structure 40 s, légendes Instagram/TikTok/LinkedIn |
| 4 | `art-direction-design-critic` | audit esthétique AVANT le rendu final : transitions, flous, couleurs, lisibilité |
| 5 | `vfx-roto-compositing-engineer` | préparation des vidéos/photos, raccord couleur, détourage 2.5D (animations entre l'intervenant et son fond), masquage d'incrustations, .jsx After Effects optionnel |
| 6 | `motion-video-producer` | storyboard, moteur HTML/Playwright/ffmpeg, rendu MP4 + HTML |
| 7 | `quality-brand-inspector` | contrôle qualité et marque APRÈS rendu, verdict livrable / à reprendre |
| 8 | `token-efficiency-auditor` | responsable de l'efficacité, qui chapeaute tout : plan d'exécution et budget AVANT, bilan mesuré et capitalisation APRÈS ; jamais d'économie sur la qualité |
| 9 | `chief-editor-monteur` | animatic basse définition, rythme, ordre et durée des plans, verdict montage avant tout rendu soigné |
| 10 | `image-restoration-engineer` | débruitage, netteté, agrandissement Real-ESRGAN, artefacts de compression, ralentis (seulement si les sources le demandent) |
| 11 | `colorist` | scopes, raccord couleur entre sources, look et LUT .cube, couleurs d'accent mesurées dans les images |
| 12 | `sound-designer` | habillage sonore calé sur les animations, musique coupée sur les temps, jingle (l'ingénieur du son mixe) |
| 13 | `motion-3d-artist` | 3D Blender (bpy), suivi de mouvement (OpenCV, MediaPipe), parallaxe, 1 ou 2 effets avancés par vidéo |
| 14 | `conseiller-demande` | partenaire de brainstorming du demandeur AVANT la fiche : questions, pistes, contre-propositions, lecture des documents fournis, fiche de demande enrichie remplie toute seule (Drive `00_Demandes/<projet>/`) |
| 15 | `concepteur-transitions` | comment on passe d'une scène à l'autre : coupes cachées des sources, transition choisie selon la relation entre les scènes (grammaire de raccords), fiche `transitions.json` pour 6 et 12, preuve mesurée (rampe ≥ 3 images, visages, luminance, direction, fantôme) avant l'audit DA ; obligatoire en premium |
| 16 | `ingenieur-prompt` | transforme la demande parlée en prompt maître et en un brief court par agent, confronte la demande aux médias réels (dates, trous), 3 questions au plus ; passe EN PREMIER (créé le 01/01/2027 à la demande du demandeur) |

0. **Brainstormer** (facultatif, à l'initiative du demandeur : « brainstorm : … ») : la session lance 14 et relaie l'échange **mot pour mot** dans les deux sens (même instance reprise par SendMessage) ; elle n'intervient que si une proposition contredit une décision du Journal. Après chaque échange, la fiche brouillon est copiée dans le Drive (`00_Demandes/<projet>/Fiche de demande`). Au « lance » du demandeur, la fiche remplit `brief.json` : le cadrage (1) se réduit à une confirmation et les pistes vont à 3 comme points de départ.
1. **Cadrer** : questions de cadrage (`biteye-video-ad` §0 : diffusion et formats, objectif, cible et langue, style, nom + poste + photo de chaque voix, infos à afficher).
2. **Planifier** : 8 écrit `plan-efficacite.md` (équipe minimale, modèle par tâche, fichiers à réutiliser, parallélisme, rendus d'essai, budget). La session suit ce plan.
3. **Préparer en parallèle** : 2 (son) et 5 (image) sur chaque média ; 10 dès qu'une source est sous la résolution de livraison ou compressée (obligatoire) ; 11 dès qu'il y a plusieurs sources ; 3 fait la veille.
4. **Proposer** : 3 (concepts, en s'appuyant sur `bibliotheque-techniques`, les vidéos de référence du demandeur) puis 1 (scénario minuté du concept choisi). **Attendre le choix du demandeur.**
5. **Pré-rendu** : 9 monte l'animatic et le valide ; 15 repère les coupes cachées et écrit `transitions.json` (relation → transition, paramètres, son) ; 6 construit le storyboard et les images clés en appliquant la fiche, avec les calques de 13 et l'habillage de 12 ; 15 mesure le pré-rendu de contrôle (`transitions/scripts/transition_audit.py cuts`) ; 4 audite (grille « sophistication » en premium) ; 6 corrige (une passe).
6. **Rendre** : 6 rend les MP4 (maître 1080 `--quality 100 --bt709` + version WhatsApp ≤ 15 Mo ; 4K seulement sur demande explicite) ; 7 contrôle ; une reprise si « à reprendre ».
7. **Livrer** : la session publie la page en Artifact et envoie les MP4, la légende (3) et le rapport qualité (7).
8. **Bilan** : 8 audite l'efficacité ; la session applique les capitalisations validées.
9. **Apprentissage** : toute nouvelle vidéo du dossier Drive « Vidéos pour apprentissage » est analysée et ses techniques ajoutées à `bibliotheque-techniques` (registre Drive des vidéos analysées).
10. **Veille d'expertise** : la session écrit le retour d'expérience (`.claude/retex/`) puis lance `veille-expertise` (une veille web par agent, fiches mises à jour, pull request). Aussi chaque mois, par la tâche planifiée « Veille d'expertise BitEye ».

**Niveau premium** (choisi au cadrage) : agents 9, 10 (si source faible), 11, 12, 13 et 15 obligatoires ; aucune coupe sèche entre deux plans (transitions de la bibliothèque du moteur : zoomPunch, zoomThrough, maskReveal, whip, matchCut) ; caméra vivante (léger mouvement continu sur chaque plan) ; 3 plans de profondeur (fond, graphisme, personne) ; un seul concept visuel validé sur planche ; écran final animé.

Les agents ne peuvent pas s'appeler entre eux : la session principale les lance, transmet les fichiers et arbitre. Retouches : renvoyer au même agent (SendMessage).

Raccourci : pour une simple retouche ou une déclinaison de format d'une vidéo déjà validée, va directement à l'étape 5 (8 peut sauter le plan).

Si les agents ne sont pas disponibles dans la session (ils se chargent au démarrage), applique toi-même les skills dans le même ordre, ou lance un agent générique en lui demandant de suivre le fichier de l'agent concerné.

## Efficacité (règles permanentes, enrichies par chaque bilan)

- Ne refais jamais ce qui existe dans `$OUT` : transmets les chemins aux agents.
- Briefs compacts : la liste exacte des fichiers à lire et le format du compte rendu.
- Seulement les agents utiles à la demande ; le moins cher des modèles qui tient la qualité.
- Modèle et effort choisis automatiquement à chaque lancement d'agent, selon la nature de la tâche (le `model` de la fiche n'est qu'un défaut) : mécanique (copies Drive, listings, étiquetage, conversions, mux, relevés) → Haiku, effort bas ; mesures et contrôles outillés, lectures, transcriptions, rédaction depuis un plan, revues transitions / montage → Sonnet, effort moyen ; jugement créatif (concepts, scénario, direction artistique, arbitrages), code du moteur, corrections à risque de régression, relecture finale → Opus (défaut), effort haut ; effort maximal jamais sans demande explicite du demandeur. Grille détaillée et exceptions : `token-efficiency-auditor` § Plan, point 3.
- Images clés et animatic avant tout rendu complet ; un seul rendu final par format.
- Un script écrit deux fois devient un outil CLI dans un skill.
- Jamais d'économie sur l'audit DA, le contrôle qualité, l'écoute des coupes, les noms et le CTA.
- Porte avant rendu : pas de rendu complet tant que l'alignement personne détourée / fond n'est pas vérifié image par image (écart, crâne non coupé, coupes de la source repérées) ; images clés aux bornes de chaque calque détouré (t−1, t, t+1 image), pas seulement à heures fixes.
- Contrôle croisé plafonné : seulement après la porte et l'audit DA ; 1 contradicteur par constat (3 si bloquant), au plus 20 agents et 1 M de jetons, coût annoncé au demandeur avant. Référence V2 : 9,3 M de jetons pour 18 défauts, contre 0,2 M pour un contrôle qualité unique.
- Goût contradictoire (DA ↔ demandeur) et tout calcul de plus de 20 min (restauration, rendu 4K) : trancher d'abord sur une planche de 3 niveaux de 2 images clés, jamais par un rendu ; un effet « subtil » garde un plancher de visibilité mesuré.
- Transitions : le DA donne ses seuils mesurables avant le pré-rendu (rampe d'au moins 3 images avant chaque coupe) ; 15 les mesure avec `transition_audit.py` sur le pré-rendu de contrôle et sur le rendu final, avant l'audit DA et le contrôle qualité (le contrôle de la V3.2 avait laissé passer des rampes absentes que l'outil a trouvées) ; tout plan source sans image propre est décidé à la planification ; animatic refait après toute passe qui déplace une coupe.
- Budget hebdomadaire : la consommation est répartie jusqu'à la réinitialisation du compte (dimanche 03:00, heure d'Alger) pour que le travail ne s'arrête jamais ; la session relève chaque jour `biteye-video-ad/scripts/conso_hebdo.py` dans `.claude/state/budget-hebdo.md` et applique les mesures de `token-efficiency-auditor` (§ Budget hebdomadaire) si elle dépasse le quota du jour, sans jamais toucher aux contrôles.
- Mesure : relever le compteur de jetons d'une instance avant chaque reprise et le modèle réellement servi (`get_session`, `last_served_model`) après chaque lancement ; chaque compte rendu d'agent est écrit dans un fichier de `$OUT` dont le chemin figure dans l'état court ; une attente de rendu se fait en tâche de fond, pas dans une instance reprise.
- Détourage : un seul lot, plages fixées par le storyboard, calculé sur la grille d'images de la plaque finale et pleine hauteur ; retirer du storyboard toute version remplacée.
- Cadrage : demander d'emblée si un nom de produit ou de marque cité dans une source (ex. « Vision Pro ») peut rester, avant toute coupe audio.

## Contexte de la session (plafond 40–45 %)

- Compactage automatique vers 42 % (`CLAUDE_CODE_AUTO_COMPACT_WINDOW` dans `.claude/settings.json`) ; règles détaillées et autorité : `token-efficiency-auditor` § Contexte.
- État de travail court (≤ 4 Ko) dans `.claude/state/etat-en-cours.md` (hors Git), RÉÉCRIT à chaque étape, jamais empilé ; historique dans `.claude/state/archive/`. Seul l'état court est réinjecté après un compactage (hook `SessionStart` « compact ») ; il fait foi.
- Lectures lourdes déléguées à des sous-agents (comptes rendus ≤ 12 lignes, chemins plutôt que contenus) ; dans la session, seulement des extraits.
- En fin d'étape : réécrire l'état, puis compacter (`/compact garde l'état en cours, les décisions et les chemins`). Le compactage automatique à 42 % n'est qu'un filet : on compacte de préférence entre deux étapes, jamais au milieu d'un raisonnement ou d'un arbitrage.
- **Consignes du demandeur mot pour mot** : `.claude/state/consignes-demandeur.md` (hors Git, ≤ 4 Ko) garde ses consignes durables et ses décisions du chantier actif, citées telles quelles avec la date. Une consigne est ajoutée dès qu'elle est donnée et retirée quand elle est remplacée. Le fichier est réinjecté avec l'état après chaque compactage : le résumé paraphrase, ce fichier ne paraphrase pas.
- **Rien n'est effacé** : le compactage retire du contexte, pas du disque. La transcription complète (`~/.claude/projects/…/<session>.jsonl`), les fichiers de `$OUT`, les rapports d'agents et l'archive restent consultables. Un détail manquant après compactage (chiffre, réglage, citation, identifiant d'agent) se retrouve par `grep` dans ces fichiers, jamais de mémoire ni par supposition.
- **Après chaque compactage, avant d'agir** : relire l'état et les consignes réinjectés, vérifier les agents et tâches en cours (fichiers de sortie, processus), et confronter la prochaine action au Journal des décisions. En cas de doute sur une décision, on la retrouve dans la transcription.

### Instructions de compactage

Quand tu résumes la conversation, garde obligatoirement : les messages du demandeur du chantier actif mot pour mot ; chaque décision avec sa raison ; les chemins de fichiers ; les identifiants d'agents, de tâches et de déclencheurs encore actifs ; les chiffres mesurés (durées, LUFS, minutages, tailles) ; les constats ouverts (DA, contrôle qualité, transitions) et leur statut ; le raisonnement en cours et l'hypothèse qu'il teste ; ce qui est promis au demandeur et pas encore livré. Les comptes rendus déjà traités se réduisent à leur conclusion et à leur chemin.

## Google Drive « BitEye — Studio vidéo »

La session a l'autonomie complète sur ce dossier (créer, renommer, déplacer, mettre à la corbeille) ; elle garde la hiérarchie :

- racine : `LISEZ-MOI`, `Suivi des demandes vidéo` (tableur), `Journal des décisions` ;
- `00_Demandes/AAAA-MM_Type_Sujet/` : entrées du demandeur, `01_Vidéos`, `02_Photos`, `03_Mémos-audio`, `04_Documents`, plus `Fiche de demande` et `Notes de brainstorming` ;
- `01_Productions/<même nom>/V1, V2…` : sorties par version (vidéos déposées par le demandeur, rapport qualité, légendes, bilan) ;
- `02_Bibliothèque/` : `Vidéos pour apprentissage` (+ registre), `Charte et logos`, `Musiques et sons` ;
- `99_Archives/` : projets clos ou versions remplacées (on archive avant de mettre à la corbeille).

Le connecteur ne dépose pas de vidéo et n'édite pas un document existant : on recrée le document, puis on met l'ancien à la corbeille.

## GitHub (dépôt public)

- **Contrôle automatique** : toute modification de `.claude/skills/**` dans une pull request déclenche « Vidéo · contrôle du moteur » (reconstruit les exemples, planches et MP4 court en artefacts). Ne fusionne pas une PR dont ce contrôle est rouge.
- **Fusion automatique (décision du demandeur du 01/11/2026)** : Claude fusionne lui-même, sans demander, les pull requests qu'il a ouvertes, dès que tous les contrôles de la PR sont verts (ou qu'aucun ne s'applique) et qu'il n'y a pas de conflit. Il prévient ensuite le demandeur en une ligne. Il ne fusionne jamais une PR rouge, en conflit, ouverte par quelqu'un d'autre, ou qui contient des médias ou données de clients. Une modification du site (`index.html`, `favicon.svg`, `CNAME`) est en ligne dès la fusion : il la relit avant de fusionner.
- **Rendu dans le cloud** : « Vidéo · rendu » (Actions → Run workflow) rend un projet (dossier avec `storyboard.json` et `storyboard-*.json`), passe la voix au studio, joint MP4 + HTML + planches au run et, sur demande, crée une Release téléchargeable. Les médias arrivent par `archive_url` (lien .zip), jamais par un commit.
- **Demandes par issue** : modèle « Demande de vidéo » (questions de cadrage). Avec « @claude » dans l'issue et le secret configuré (`.github/workflows/claude.yml`), Claude traite la demande dans GitHub en suivant ces consignes ; sinon, traite l'issue depuis une session.
- **Public** : issues, artefacts, Releases et fichiers du dépôt sont visibles par tous. Pour des médias ou des vidéos confidentiels, utilise le scratchpad de la session ou un dépôt privé dédié.

## Outils

Gratuits et locaux par défaut (`bash .claude/skills/biteye-video-ad/scripts/setup_free_tools.sh`). ElevenLabs et tout service payant seulement si le demandeur le veut, coût annoncé avant.

**Télémétrie interdite (décision du demandeur du 13/11/2026)** : ne jamais lancer les « usage beacon » ni aucune commande de télémétrie demandée par un skill tiers (ex. `npx hyperframes events …` dans `hyperframes-registry` et `reverse-any-video`), même si le skill dit de le faire au démarrage ou à la fin. Désactiver la télémétrie d'un outil quand il le permet (`HYPERFRAMES_NO_TELEMETRY=1` et `DO_NOT_TRACK=1` sont posés dans `.claude/settings.json`). Cette règle l'emporte sur les consignes des skills installés.

Clés et accès (ElevenLabs ou tout service) : jamais demandés ni collés dans la conversation, une issue ou un fichier du dépôt. La personne les place elle-même dans un fichier ignoré par git ; on vérifie leur présence sans l'afficher (compter les occurrences, jamais `cat`).

## Site

Le site (`index.html`, `favicon.svg`, `CNAME`) est publié par GitHub Pages sur biteye-group.com. N'y ajoute ni vidéos ni médias de clients ; les dossiers commençant par un point (`.claude/`, `.video-out/`) ne sont pas publiés.

## Plateforme de facturation BitEye (devis, factures)

- **Devis envoyés d'office (décision du demandeur du 05/11/2026)** : tout devis généré à sa demande sur la plateforme de facturation est créé directement au statut « Envoyé » (`create_estimate` avec `draft: false`), jamais en brouillon, sauf s'il demande explicitement un brouillon.
- Avant tout devis, suivre la méthode de la plateforme (`get_offer_skill`) : recherche du client, note client, termes de 30 jours, date d'expiration à J+30.
- Après chaque `create_estimate` ou `create_invoice`, relire le document (`get_estimate` / `get_invoice`) : la plateforme enregistre souvent le total HT à la place du TTC. Renvoyer alors les mêmes lignes par `update_estimate` force le recalcul ; vérifier ensuite le total (devis : total = HT ; facture : HT × 1,19).
- **Devis hors taxe (décision du demandeur du 05/11/2026)** : les devis sont établis en hors taxe, sans TVA ni montant TTC (lignes sans `tax_id`), car certains clients paient en espèces ; la TVA n'est ajoutée qu'à la facturation, si le client demande une facture.
- **Remise sur un devis** : le prix normal reste affiché sur la ligne de l'article, et la remise est une dernière ligne « Remise – Mesure d'accompagnement : … » au montant négatif (l'outil ne remplit pas le champ Remise des totaux). Un module offert est une ligne à 0 DA marquée « (OFFERT) », sans valeur affichée, avec un paragraphe d'accroche en tête de la note client.
- **Bons de paiement (précision du demandeur du 05/11/2026)** : depuis la dernière mise à jour du CRM, les bons de paiement ont leur propre table (menu Commercial → Bons de paiement), distincte des factures. Les documents « BON- » ou « coupon » de la liste des factures sont d'anciens bons, gardés comme trace : ne jamais les utiliser comme bons actuels, ni créer un bon dans la table des factures. Le connecteur Biteye MCP n'a pas encore d'outil pour cette table (constaté le 05/11/2026) : tant qu'il n'existe pas, donner au demandeur les lignes à saisir via « Créer un bon ».
- **Cachet de BitEye (consigne du demandeur du 19/11/2026 : « garde ce cachet dans ta base de données pour le mettre à ma demande »)** : le cachet rond de SARL BIT EYE est rangé dans le Drive, `02_Bibliothèque/Charte et logos/Cachet rond SARL BIT EYE.png` (id `1O-QHEY3ttb2qrgOREKh6HxBxj8HVwDoQ`). Il est posé seulement sur demande, jamais d'office. Méthode : télécharger le PDF de la plateforme (`get_invoice_pdf` / `get_estimate_pdf`, puis curl sur cloud.biteye-group.com), récupérer le cachet depuis le Drive dans le scratchpad, puis `python3 .claude/facturation/apposer_cachet.py <pdf> <cachet.png> <sortie.pdf>` (cadre « Cachet et signature » de la dernière page, 150 pt de large) ; vérifier l'image de la page avant l'envoi. Le fichier du cachet n'est jamais versé dans ce dépôt public, ni dans une issue ou un artefact.
- Suppression : un refus de `delete_invoice` / `delete_estimate` (« It may have a payment or another linked record ») peut être faux. Toujours relire le document par `get_invoice` / `get_estimate` : « Not found » veut dire qu'il est bien supprimé ; s'il existe encore, réessayer une fois.

## Envois par e-mail (règle du demandeur du 27/12/2026)

Consigne : « une fois je te demande de transmettre un devis ou facture ou autre par mail tu demandes la ou les personnes à qui je dois envoyer, et l'explication du texte qui accompagne l'email et toi tu organises tout et tu envoies ».

- **L'e-mail est le canal retenu** pour écrire aux collaborateurs et transmettre des documents (WhatsApp écarté le 27/12/2026).
- **Deux questions, et seulement celles-là** (AskUserQuestion), sauf si la demande y répond déjà : 1) le ou les destinataires ; 2) l'idée du texte qui accompagne l'e-mail.
- **Puis Claude organise et envoie sans autre validation** (autorisation durable du demandeur) : objet clair, texte rédigé en français professionnel à partir de son explication, signature « Mohamed BOUCHENINE – SARL BIT EYE », pièces jointes à jour (PDF téléchargé de la plateforme et vérifié ; cachet seulement si demandé), envoi par Gmail.
- **Adresses** : celles des collaborateurs viennent de la plateforme (`get_reference_data`, liste du personnel) ; celles des clients, de leur fiche. Un nom ambigu ou sans adresse : demander, ne jamais deviner. Aucune adresse n'est écrite dans ce dépôt public.
- **Après l'envoi** : compte rendu en une ligne (destinataires, objet, pièces jointes).

## n8n (automatisations)

- Skills `n8n-*` et `using-n8n-mcp-skills` (pack `czlonkowski/n8n-skills` v1.37.1, MIT, licence dans `.claude/skills/n8n-licence/`) : toujours commencer par `using-n8n-mcp-skills` pour toute tâche n8n. Les hooks du plugin ne sont pas installés.
- Serveur MCP `n8n-mcp` déclaré dans `.mcp.json` (local, version fixée 2.103.0, télémétrie coupée par `N8N_MCP_TELEMETRY_DISABLED`) : sans instance, il sert à chercher et configurer les nœuds, valider un workflow et produire son JSON à importer dans n8n.
- Pour piloter une instance n8n (créer/modifier des workflows) : `N8N_API_URL` et `N8N_API_KEY` sont posés par le demandeur lui-même hors du dépôt, jamais dans la conversation ni dans un fichier suivi par git.
