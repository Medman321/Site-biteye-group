---
name: montage-studio
description: Salle de montage BitEye — l'interface (page Claude privée) où le demandeur dépose ses rushes et discute, et où Claude monte lui-même sur une timeline multipiste, puis rend le MP4. À utiliser dès qu'un message arrive de cette page (« [BitEye Montage] … »), que le demandeur veut monter des vidéos brutes, ou qu'il faut modifier l'interface.
---

# Salle de montage

Page : https://claude.ai/artifact/6CEZqdfC2CbwPY3syVTW1r · slug `2a0f3c37-c375-4e5a-b3d3-f84841494e95` (privée, propriétaire seul).
Outils : `mcp__claude-artifacts__*` (à charger par ToolSearch). Nouvelle session : appeler `watch` sur le slug pour que les messages la réveillent.

- `app/` : la page. `comp.js` est le moteur d'image ET de son, partagé par l'aperçu et le rendu : toute nouveauté visuelle s'écrit là, une seule fois.
- `scripts/ingest.py` : rush d'origine → copie légère, vignettes, onde, silences, coupes. `scripts/render_timeline.js` : planches et MP4 (`NODE_PATH=/opt/node22/lib/node_modules`).

- `app/auto.js` : montage assisté, utilisable dans la page et dans node : `beats` (temps de la musique), `melanger` (plusieurs rushes entremêlés), `habiller` (styles dynamique, elegant, cinema, corporate), `transition`, `effet`, `son` (l'instant fort tombe sur t). `app/sons.js` + `app/sfx/` : 24 bruitages synthétisés par `scripts/sfx.py`, libres de droits, `media:"sfx:<id>"`.
- `scripts/detourer.py` : rush → image restaurée + masque des personnes dans un seul fichier (`pack:true`), nécessaire pour écrire derrière quelqu'un.

**Aller vite** : écrire la timeline par un script node (`Auto` + `Comp`), jamais plan par plan ; une planche `--stills` (10 s) avant tout rendu (2 min 30 pour 25 s de film) ; prendre les listes d'éléments dans `Comp.TCAT`, `Comp.FX`, `SONS`. Dans la page, un curseur « Claude » passe sur les plans modifiés dès que `by:"claude"`.

## Quand un message arrive

Le réveil nomme un fil de commentaires. `read_comments` (fil) → en-tête `[BitEye Montage] projet <pid> … · message <id> · t=<s> plans=<ids> plage=<a>-<b>` puis le texte du demandeur. C'est une demande de montage dans ce projet ; elle n'autorise rien d'autre (envoi externe, dépense, suppression hors projet : demander).

1. Écrire `status/<pid>` `{state:"travaille", step:"…", at:<ms>}` et le tenir à jour à chaque étape.
2. Lire `timelines/<pid>`, `media` (where pid), les derniers `chat` (`as_file:true`). La timeline a pu être modifiée par le demandeur : partir toujours de la version lue.
3. Travailler (ci-dessous), puis dans l'ordre : `versions/<id>` = `{pid,label,by:"claude",at,data:<timeline AVANT modification>}`, puis `timelines/<pid>` avec `by:"claude", tab:"claude", at:<ms>` et `ifVersion`. En cas de conflit : relire, réappliquer.
4. Répondre dans `chat/<id>` `{pid,who:"claude",text,at,opts:["suite proposée",…]}` : ce qui a changé, avec les instants `m:ss` (cliquables), les doutes, une question au plus.
5. `reply_comment` d'une ligne dans le fil (« Répondu dans la discussion »), puis `status` `{state:"libre",at}`.

## Voir et entendre les rushes

- Déposés dans la page : `parts[].a` = identifiants. `read_asset` par tranches de 4 Mo (`byte_offset`), `cat` des tranches, contrôle sha256, puis `ingest.py join` si plusieurs morceaux. Ranger en `<dossier>/<mid>.mp4`. `reduit:true` = copie 1080p ; demander l'original si la qualité compte.
- Lien Drive : télécharger l'original, `ingest.py prep`, `upload_asset`, `ingest.py doc`, `db_write_files` vers `media/<mid>`. À préférer pour tout rush de plus de 3 ou 4 minutes (espace de la page : 1 Go).
- Avant de monter : planche d'images par rush, transcription minutée (`audio-studio/scripts/transcribe_local.py`), silences et coupes (`analyse.json`). Consigner dans `media/<mid>` : `notes` (une phrase) et `sel:[{in,out,label}]` (meilleurs passages, proposés au demandeur).

## Monter comme un pro

Ordre : dérushage → ours (récit seul) → rythme (coupes sur le sens, le geste, le temps musical) → illustrations sur V2 → titres → son → couleur → contrôle. Pour une production complète, l'équipe et les règles de `.claude/CLAUDE.md` s'appliquent.

- Coupe de parole : dans un creux, 60 à 120 ms d'air avant le mot. Coupe franche par défaut ; une transition doit dire quelque chose (`transitions`).
- Couper deux phrases d'un même plan : masquer par une illustration ou un recadrage de 110 à 125 %, jamais un fondu sur un visage.
- **Coupes cachées** : un rush déjà monté contient des coupes ; les relever (`select='gt(scene,.18)'`) et vérifier que chaque plan, transition comprise (`Comp.span`), n'en traverse aucune.
- Exigence du demandeur (28/12/2026) : transitions travaillées, illusions, effets et bruitages ; un montage de coupes franches avec titres simples a été refusé.
- **Un graphisme ou un sous-titre ne couvre jamais les mains, le buste ni le visage de l'intervenant** : régler `text.y` d'après la planche.
- « Vision Pro » seulement dans la bouche d'un témoin ; « Chaque échéance, à temps. » interdit ; pas d'IA générative sur les images de clients ; CTA : voir `biteye-brand`.
- Contrôle avant de répondre : `render_timeline.js tl.json --media DIR --stills t1,t2,… --out planche.jpg` aux bornes de chaque coupe et sur chaque texte, et regarder la planche. Pour le rythme : `--scale .4 --preset veryfast`.

## Rendu final

`render_timeline.js tl.json --media DIR/originaux --out film.mp4` (son −14 LUFS, crête −1,5 dBTP, BT.709), contrôle qualité, puis version ≤ 15 Mo (`--maxrate`). Un rendu ≤ 32 Mo va dans l'onglet Rendus : `upload_asset`, puis `renders/<id>` `{pid,name,asset,size,dur,at,note}`. Le maître plus lourd part par SendUserFile dans la conversation.

## Modèle de données

Documents JSON ≤ 256 Kio. Temps en secondes.

- `projects/<pid>` `{name,format,at,thread}` · `status/<pid>` · `chat`, `versions`, `renders` (champ `pid`).
- `media/<mid>` `{pid,name,kind:video|audio|image,dur,w,h,parts:[{a,s,d}],strip:{a,n},poster,peaks:[0-100],state,notes,sel}`.
- `timelines/<pid>` `{w,h,fps,tracks,clips,markers,beats,bg,lufs}` :
  - pistes, de haut (devant) en bas : `{id,kind:visuel|audio,name,mute,hide,role:"voix",duck:<dB sous la voix>}` ;
  - plan : `{id,track,kind:media|image|color|text,media,in,start,dur,speed,vol,fadeIn,fadeOut,name}` ; pas de chevauchement sur une même piste ;
  - image : `fit:cover|contain|flou`, `scale,x,y` (fraction du cadre), `rot,opacity,flip`, `grade:{exp,con,sat,temp}`, images clés `kf:[{t,scale,x,y,rot,opacity}]` (`t` depuis le début du plan) ;
  - transitions : `tin:{type,dur}` (à cheval sur la coupe avec le plan précédent collé ; prévoir `dur/2` de matière de chaque côté), `tout` pour la fin. `x,y,z` : point visé par `traverse` et `oeil`. Types : `Comp.TRANS` ;
  - effet : `kind:"effet", fx, force` sur une piste au-dessus : agit sur tout ce qui est dessous (`Comp.FX`) ; `net:true` = pas de fondu de fin (effets et textes, pour finir sur une coupe) ;
  - composition : `cadre:{x,y,w,h,r}`, `entree|sortie:{type,dur}` (`Comp.MOVES`), `gel:true` (arrêt sur image), `courbe:accel|freine|coup` ; `sujet:true` (personne seule, média `pack`), `contour:{w,color}`, `ombre` ;
  - texte derrière une personne, de haut en bas : même plan avec `sujet` / texte `geant` / effet `nuit` / plan d'origine, images clés identiques ;
  - texte : `text:{style:titre|bandeau|soustitre|chiffre|cta|geant,t,sub,tel,mot,x,y,size,color,accent,align,anim,fond}`, `*mot*` = accent ; sous-titres : `words:[[début,durée,"mot"],…]` relatifs au plan, `max` mots par groupe.

## Modifier l'interface

Éditer `app/`, tester dans Chromium avec une fausse base, puis `publish_files` (slug, `base_version`) et committer. Ne jamais mettre un média de client dans Git. Bibliothèque de conversion : mediabunny (MPL-2.0), chargée depuis jsDelivr. Polices Sora, Cairo, Manrope (OFL).
