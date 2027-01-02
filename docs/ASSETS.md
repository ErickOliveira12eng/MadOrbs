# Assets: where the game data comes from

Everything in `public/assets/` (models, textures, orb skins, sounds, maps) is original Babo Violent 2
content, except the announcer's voice (`sounds/announcer/`) and the music (`sounds/Menu.ogg`,
`sounds/Music.ogg`), below.

## Announcer voice (CC BY-SA 4.0)

`public/assets/sounds/announcer/` is the
[WARLORD Announcer Audio Pack](https://voicebosch.itch.io/warlord-announcer-audio-pack) by
**VoiceBosch** (part of the SoundBiter SFX library), released under
[Creative Commons Attribution-ShareAlike 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
("Preferred Attribution: VoiceBosch"). Nine of its 29 lines are used (Start, Double Kill, Triple
Kill, Dominating, Unstoppable, First Blood, Revenge Kill, Mission Failed, Objective Completed); the files were only renamed (the list is in `LICENSE.txt` next to them). What the license asks:
credit (VoiceBosch, the pack, its link, the license; in this file, in `public/assets/NOTICE.txt`
and in the Terms of use, "Source code and license"), and that edited versions of these sounds be
shared under CC BY-SA 4.0 too. Edit a file? Say so in `LICENSE.txt`.

## Music (CC BY 3.0, OGA-BY 3.0)

Both tracks are by **GTDStudio (Palrom)**, from OpenGameArt.org, and replaced the original game's music
on 2026-10-10 (Erick's choice, to keep the Steam release clear of the original content):

- `sounds/Menu.ogg`: [NИNN (metal)](https://opengameart.org/content/n%D0%B8nn-metal), CC BY 3.0.
- `sounds/Music.ogg`: Doom, Skirmish and Dirby day from
  [Triple kill (multiple tracks)](https://opengameart.org/content/triple-kill-multiple-tracks), OGA-BY 3.0,
  joined in that order into one 3:54 loop (each track is a loop, so they meet at their loop points, with
  10 ms fades against clicks).

Changes: levelled to the old tracks' loudness (game -13.8 LUFS, menu -18.9 LUFS: the in-game balance with
the sound effects stays the same), the menu track's first 0.12 s of silence cut, Ogg Vorbis q5. Both licenses
allow commercial use and ask for credit: in this file, `public/assets/NOTICE.txt` and the Terms of use
("Source code and license").

## Low-life heartbeat (CC0)

`sounds/Heartbeat.wav`: four beats (4 s, 22.05 kHz mono) of "heartbeat-60bpm.wav" by **loudernoises**
([Freesound 332821](https://freesound.org/s/332821/), "A synthesised heartbeat created using MATLAB"), released under
Creative Commons 0. No credit is required, it is given anyway. The cut starts in the silence between two beats so the
loop has no click; `tools/make-heartbeat.py` makes it from the original (`soundlab/sources/heartbeat/`, private).

## Menu sounds (ours)

`sounds/ui/*.mp3` (the clicks, the purchases, the unlock of the start screen and the Workshop, 13/12/2026): made for Mad
Orbs with ElevenLabs' sound effects (a plan with a commercial licence), chosen in the admin's Sons screen, trimmed and
levelled by `tools/install-ui-sounds.py`. Not from Babo Violent 2.

## Original Babo Violent 2 content (GPL v3)

David St-Louis ("Daivuk"), one of the game's creators at RndLabs, published the whole content
folder (models, textures, sounds, music, maps) in the game's source code repository,
[github.com/Daivuk/BaboViolent2](https://github.com/Daivuk/BaboViolent2): commit `a6596d1`
("Merged Engine + Added content", 2012-12-07), two days after adding the GNU GPL v3 as the
repository's license (`LICENSE.txt`, commit `35f1b42`). Mad Orbs uses these files under the GPL v3.

`public/assets/ORIGINAL-LICENSE.txt` is the end-user license that shipped with the 2006 freeware
game (personal use only). It is part of the content folder as published.

Obligations that come with the GPL v3, for the whole game (its code is derived from the GPL code
too): players must be able to get the source code of what they receive, and the license notices
stay with the files (`public/assets/NOTICE.txt`, this page). The game that runs in the browser is
published at [github.com/ErickOliveira12eng/MadOrbs](https://github.com/ErickOliveira12eng/MadOrbs),
with the full GPL v3 text in `LICENSE`. The online game server only runs on madorbs.com's machine
and is never distributed, so it is not part of that repository.

## Changes

- `maps/BOSS-Vesuvio.bvm`: a made-over copy of `maps/CTF-Reticulated.bvm` (by "Vesuvius", GPL v3 like the rest),
  written by `tools/make-boss-map.mjs` on 31/10/2026 for a boss mode: the lava theme instead of the city one (no rain),
  the tower in the middle made floor, the four spawn points next to it removed, lava painted on the floor where the boss
  stands, and the flag pods zeroed (Deathmatch and Team Deathmatch only). The original map is unchanged.
- `models/LifePack.DKO`: the cross is green (material "02 - Default", ambient and diffuse colour)
  instead of red. A red cross on white is the Red Cross emblem, protected by the Geneva Conventions
  and national laws; the Red Cross asks games not to use it.
- Since 01/01/2027 the game draws its weapons and most of what is picked up, thrown or left on the floor from shapes built in
  code (`src/client/render/parts.ts`, `guns.ts`, `props.ts`: Mad Orbs' own work, GPL v3). The original models of those
  (`SMG.DKO`, `ShotGun.DKO`, `Sniper.DKO`, `DualMachineGun.DKO`, `ChainGun.DKO`, `Bazooka.DKO`, `PhotonRifle.DKO`,
  `FlameThrower.DKO`, `Grenade.DKO`, `CocktailMolotov.DKO`, `Nuclear.DKO`, `LifePack.DKO`, `Rocket.DKO`, `Douille.DKO`,
  `Hand.DKO`) stay in the folder, no longer downloaded; the knives, the shield, the gibs, the flags and the mini bot are
  still the original's.
- `models/Knife.tga` (the popup knives' picture): redrawn at 512x512 (it was 64x64) keeping the original drawing, by
  `tools/redraw-knife.py` on 21/12/2026: the same two blades, the shape traced from the original and smoothed, the steel
  shaded where the original was light and dark, a bright cutting edge, the blood stains where the original had them.
- `skins/skin16.tga`: the original company's name ("RndLabs") replaced with "MAD ORBS", in the
  same pixel lettering (2 px strokes, 18 rows, blue on red, between the same green octagons). Redrawn by
  `tools/make-exclusive-skins.mjs` on 31/10/2026, 256x128 (Mad Orbs' own work, GPL v3): smaller letters drawn in code,
  "MAD ORBS" at the front and at the back, and rings around the poles.
- `skins/skin01.tga` (the tennis ball) and `skin03.tga` (the lightning bolt): redrawn by `tools/make-exclusive-skins.mjs`
  on 30/10/2026, 256x128 (Mad Orbs' own work, GPL v3). The originals drew the same ideas by hand on their 64x32
  textures: a ball in two interlocking halves, and one zigzag stroke around the Orb.
- `skins/skin04.tga` (the star): redrawn by `tools/make-exclusive-skins.mjs` on 31/10/2026, 256x128 (Mad Orbs' own work,
  GPL v3). The original painted the same idea in soft blurs at 64x32: an 8-point star at each pole on a toothed dark disc.
- `skins/skin06.tga` (the world map): drawn by `tools/make-exclusive-skins.mjs` on 31/10/2026, 256x128 (Mad Orbs' own
  work, GPL v3), in place of the original's blurred round patches (a cow print redrawn the same morning, kept as a draft).
  The coastlines are Natural Earth's 1:110m land (naturalearthdata.com, public domain), simplified.
- `skins/skin07.tga` (the belt): the original's drawing (two rails around the middle, two rings with a hole) measured on
  its 64x32 grid and redrawn with smooth curves at 256x128 by `tools/make-exclusive-skins.mjs` on 31/10/2026.
- `skins/skin08.tga` (the grille band): the same, the original's drawing (a band with an oval grille at the front, slits
  and windows) measured and redrawn sharp at 256x128 on 31/10/2026.
- `skins/skin18.tga` (the two faces), `skin21.tga` (the bars) and `skin22.tga` (the waves): the same, redrawn sharp at
  256x128 on 31/10/2026; the faces' discs are now true circles on the Orb, and the waves flatten into rings near the
  poles instead of pinching.
- `skins/skin11.tga` (the basketball) and `skin23.tga` (the yin-yang): the original's ideas redrawn sharp at 256x128 on
  31/10/2026 (the seams and caps of a real ball; the symbol face on and on the back, its line turning smoothly between).
- `skins/skin12.tga` (the beach ball) and `skin14.tga` (the eye): the original's drawings redrawn sharp at 256x128 on
  31/10/2026 (six gores and round caps; a round pupil, an iris with fibres, thin veins).
- `skins/skin02.tga`, `skin05.tga`, `skin09.tga`, `skin10.tga`, `skin13.tga`, `skin15.tga`, `skin17.tga` and `skin20.tga`
  (stripes, segments, plain, grid, bricks, nuclear, checkers, dots): simple patterns, written as code in
  `tools/make-exclusive-skins.mjs` on 28/11/2026 with the same look, so every skin of the game now comes from that script.
- `skins/skin19.tga` (a baseball): no longer offered (too close to the tennis ball); the file stays for old pages, a loop
  drawn by `tools/make-exclusive-skins.mjs` on 28/11/2026.
- `skins/skin24.tga`, `skin25.tga`, `skin26.tga`, `skin27.tga`, `skin28.tga` (Honeycomb, Flames, Royal, 8 Ball, Camo):
  new skins, not from the original game, drawn by `tools/make-exclusive-skins.mjs` for the Waves mode's milestones
  (Mad Orbs' own work, GPL v3 like the rest). The Flames, the 8 Ball and the Camo are 256x128, the others 64x32 like the
  original skins. The Royal left the game on 31/10/2026 (its file stays), and the Camo lost its bandana that day.
- `skins/skin29.tga` (the Skull): a new skin, not from the original game, drawn by `tools/make-exclusive-skins.mjs` on
  31/10/2026 (Mad Orbs' own work, GPL v3), 256x128.
- `skins/skin30.tga` to `skin39.tga` (Soccer Ball, Lava, Crystal, Galaxy, Leopard, Tiger, Watermelon, Jupiter, Dragon
  Scales, Volleyball): new skins, not from the original game, drawn by `tools/make-exclusive-skins.mjs` on 31/12/2026
  (Mad Orbs' own work, GPL v3), 256x128.
- The finishes (gold, chrome, neon) are computed in code, no files: `src/client/render/finish.ts`, the neon's light in
  `src/client/render/neon.ts`.
- The Survival crowns (`menu/crown-bronze.png`, `crown-silver.png`, `crown-gold.png`): pictures of the crown model
  that `src/client/render/crown.ts` builds in code, not from the original game (Mad Orbs' own work, GPL v3).
- Files of the original folder that the game doesn't use (old menus, medals, arrows, cursors, the
  original company's logo, the bitmap font, `Bomb.DKO`, `FlagPole.DKO`, `ControlOver.wav`...) were
  deleted: 43 files.

## History

From 2026-09-30 to 2026-10-02 the project took `ORIGINAL-LICENSE.txt` as the license of the files
and replaced the orb skins, effect textures, HUD pictures, map theme textures, 3D models and sounds
with new ones made by scripts (`tools/assets/`, commits `bc90a15`, `ee4292e`, `45d1aea`,
`6ae489d`, `e1ed2ab`). On 2026-10-01 the GPL release above was found: the sounds came back that
day and everything else on 2026-10-02 (the scripts were removed then; they are in the git history).

The start screen background (`public/menu-bg.webp`, `tools/make-menu-bg.mjs`), the link previews
(`public/og-image*.jpg`, `tools/make-og-image.mjs`) and the guide pages' pictures
(`public/guia/`, `tools/make-guide.mjs`) are rendered by the game; rerun those tools when the
models or textures change (they live in the private repository with the other browser-driven tools).

The skins' chest (since 01/01/2027) has no model file: `src/client/chest/model.ts` builds and paints it in code, and five of its
sounds are made in the page (`src/client/chest/sound.ts`; the others are the game's own). Its pictures on the start screen
(`public/menu/chest-filling.webp`, `chest-full.webp`) are rendered from that model by `tools/make-chest-pics.mjs`; the aim on
its plate is the logo's, below. The scene behind the crosshair's page (`public/menu/aim-scene.webp`) is rendered by the game too
(`tools/make-aim-scene.mjs`).

The site icon (`public/brand/icon.png`: the camouflaged Orb's head with its red bandana) and the logo
(`public/brand/logo-full.png`: "MAD ORBS" in one line, white letters with a golden aim as the O) are not from the original
game. Since 02/01/2027 the logo is a drawing of our own, `tools/brand/logo.svg` (its letters are outlines of the Anton font, SIL
Open Font License; the aim is ours), made into pictures by `tools/make-logo.mjs`. The head (`tools/brand/orb-head.png`) is flat
art made with OpenAI's GPT Image 2.5, as are the characters of the store pictures, `public/press/` and
`public/og-image*.jpg`. `tools/make-icons.mjs` makes the favicons
(`public/favicon-*.png`, `favicon.ico`, `icon-192.png`, `apple-touch-icon.png`) and the other logos (`public/brand/`) from them.
