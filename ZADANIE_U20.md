# BetClub — IIHF World Championship U20 2027 (MS juniorov)

> **Legenda:** ✅ = hotovo v `main` (produkcia) &nbsp;|&nbsp; 🟠 = hotovo v `develop` &nbsp;|&nbsp; 🔲 = nie je implementované

Súťaž: **IIHF World Championship U20 2027** · slug `wjc2027` · schéma `wjc2027` · šport `hockey`

**Základné pravidlo:** U20 používa celý kód IIHF 2026. Hokejové endpointy si schému vyberajú
podľa súťaže — `api/helpers/hokej.php` (`HOKEJ_SCHEMY`, `hokej_sutaz()`): parameter
`competition_id`, inak aktívna súťaž používateľa, inak IIHF 2026.

---

## Formát

- 26. 12. 2026 – 5. 1. 2027, Edmonton (Rogers Place) a Red Deer (Marchant Crane Centrium)
- Skupina A (Red Deer): Švédsko, Fínsko, Spojené štáty, Slovensko, Nemecko
- Skupina B (Edmonton): Česko, Kanada, Švajčiarsko, Lotyšsko, Nórsko
- 20 zápasov skupín (č. 1–20), zápas o zostup 5A–5B (č. 21, fáza `REL`),
  štvrťfinále 1A–4B, 2A–3B, 1B–4A, 2B–3A (č. 22–25), semifinále so znovunasadením (26–27),
  o bronz (28), finále (29)
- Časy skupín a odkazy: Flashscore (`hockey/world/wch-u20`). Časy play-off: Wikipedia.

## Bodovanie

Ako IIHF 2026 — hodnotí sa výsledok **po 60 minútach**.

| Situácia | Skupiny, o zostup | Play-off |
|---|:---:|:---:|
| Správny víťaz / remíza | 3 | 5 |
| Správny počet gólov domácich | +1 | +1 |
| Správny počet gólov hostí | +1 | +1 |

## Stav

### Dáta (migrácia `088_wjc2027.sql`)
- ✅ Súťaž v `admin.competitions`, schéma `wjc2027` s tabuľkami ako `iihf2026`
- ✅ Tímy so slovenskými názvami z číselníka `admin.countries` (väzba `country_code`)
- ✅ Číselník fáz A, B, REL, QF, SF, BR, F; zápas o zostup má farbu GROUP (nie je v pavúku)
- ✅ 29 zápasov s časmi v UTC, miestom a odkazom na Flashscore (skupiny); `games_pdf` ako referencia
- ✅ Hlavná skupina **Žijeme hokejom U20 2027** (migrácia `089`) — verejná, zakladateľ Milo, ako pri ostatných súťažiach
- 🔲 Tímy štvrťfinále, semifinále a finále — doplní admin v Zápasoch, keď budú známe

### Kód
- ✅ Hokejové endpointy (zápasy, tipy, tipy skupín, tabuľky, poradie, pavúk, štatistiky,
  sieň slávy, admin výsledky/zápasy/tabuľky/prepočet/testovacie dáta) podľa súťaže
- ✅ Povolené tímy pri úprave zápasu z tímov súťaže (predtým zoznam IIHF 2026 natvrdo)
- ✅ Tipy skupín: skupiny aktívnej súťaže (predtým natvrdo súťaž 1)
- ✅ Prehľad: poradie aktívnej súťaže (predtým natvrdo súťaž 1)
- ✅ Admin výsledky: filter REL (iba ak zápas o zostup existuje)
- ✅ Notifikácie: všetky hokejové súťaže, dedup s predponou `wjc2027_`, slovenské názvy tímov;
  opravené oznámenie o výsledku (čítalo neexistujúce stĺpce `home_score_tip`)

### Logo a menu
- ✅ Logo turnaja `web/public/logos/tournament_logo_wjc2027.png` (oficiálne, z Wikipédie —
  iihf.com je za ochranou proti robotom); zobrazuje sa v hlavičke, v profile (Súťaže) aj v menu
- ✅ Prepínač súťaží v bočnom menu (používateľ aj admin) je zoznam s logami turnajov
  (`components/CompetitionMenu.jsx`) namiesto `<select>` bez obrázkov

### Livescore
- ✅ Flashscore hokejový feed `f_4_{0,-1}_3_en_1` — bez AI modelu, priamo z polí
  (`api/helpers/hokej_livescore_fn.php`); riadny čas = súčet tretín, konečný stav pri OT/SO
- ✅ Beží v `run.php` (cron notifikácií, každých 5 min) — netreba nový cron;
  stopa v `admin.cron_heartbeat` ako `wjc2027_livescore`
- Zapisuje iba `ls_*`; oficiálny výsledok potvrdzuje admin, ako pri IIHF 2026

### Nasadenie
- ✅ DB-DEV-BET: migrácie 088 a 089 spustené (aj 083 cron_heartbeat)
- ✅ Produkcia (main, 19. 12. 2026): kód v2.82, migrácie 088 a 089 na DB-BET spustené
