<?php
// Priebezne vysledky hokejovych sutazi (MS U20 2027, ...) z Flashscore.
//
// Na rozdiel od futbalu (ucl_livescore_fn.php) netreba ziadny model: hromadny
// hokejovy feed obsahuje vsetko po poliach a da sa citat priamo.
//
// Polia feedu f_4_<den>_3_en_1 (sport 4 = hokej), jeden zapas = blok AA÷id¬…:
//   AB  stav: 1 nezacal, 2 bezi, 3 skoncil
//   AC  detail: 14/15/16 tretina 1/2/3, 46 prestavka, 6 predlzenie,
//       7 najazdy, 3 koniec, 10 po predlzeni, 11 po najazdoch
//   AE/AF        domaci / hostia (napr. "Slovakia U20")
//   AG/AH        konecne skore — po najazdoch vratane rozhodujuceho golu (4:3)
//   AT/AU        skore po riadnom case
//   BA/BB, BC/BD, BE/BF  tretiny, BG/BH predlzenie
//
// Zapisuju sa iba stlpce ls_* — oficialny vysledok potvrdzuje admin, rovnako
// ako pri IIHF 2026. ls_score = riadny cas (z neho su body za tip),
// ls_final = konecny stav, ak sa hralo predlzenie alebo najazdy.

const HOKEJ_FS_FEED = 'https://local-global.flashscore.ninja/2/x/feed/';

// Bloky feedu indexovane podla id zapasu. Dva dni: zapasy po polnoci UTC
// (zaciatky o 01:30) uz patria do "vcerajska" podla casu feedu.
function hokej_fs_feed(): array {
    static $idx = null;
    if ($idx !== null) return $idx;

    $idx = [];
    foreach (['0', '-1'] as $den) {
        $ch = curl_init(HOKEJ_FS_FEED . "f_4_{$den}_3_en_1");
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 15,
            CURLOPT_HTTPHEADER     => ['x-fsign: SW9D1eZo'],
            CURLOPT_USERAGENT      => 'Mozilla/5.0',
        ]);
        $raw  = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if (!is_string($raw) || $code !== 200) continue;

        foreach (explode('¬~', $raw) as $blok) {
            $d = [];
            foreach (explode('¬', $blok) as $kv) {
                $p = strpos($kv, '÷');
                if ($p === false) continue;
                $k = substr($kv, 0, $p);
                if (!isset($d[$k])) $d[$k] = substr($kv, $p + strlen('÷'));
            }
            if (isset($d['AA'])) $idx[$d['AA']] = $d;
        }
    }
    return $idx;
}

// Id zapasu z odkazu .../?mid=XXXXXXXX alebo .../match/XXXXXXXX/
function hokej_fs_mid(?string $url): ?string {
    if (!$url) return null;
    if (preg_match('/[?&]mid=([A-Za-z0-9]{8})/', $url, $m)) return $m[1];
    if (preg_match('#/match/([A-Za-z0-9]{8})(?:/|$|\#)#', $url, $m)) return $m[1];
    return null;
}

// Z bloku feedu vyrobi ls_* hodnoty. null = zapas este nezacal.
function hokej_fs_stav(array $d): ?array {
    $ab = (int)($d['AB'] ?? 0);
    $ac = (int)($d['AC'] ?? 0);
    if ($ab !== 2 && $ab !== 3) return null;          // nezacal / odlozeny
    if ($ab === 3 && !in_array($ac, [3, 10, 11], true)) return null; // zruseny a pod.

    $i = fn($k) => isset($d[$k]) && $d[$k] !== '' ? (int)$d[$k] : 0;

    // Riadny cas = sucet troch tretin; AT/AU ako zaloha.
    $reg1 = $i('BA') + $i('BC') + $i('BE');
    $reg2 = $i('BB') + $i('BD') + $i('BF');
    if ($ab === 3 && isset($d['AT'], $d['AU'])) {
        $reg1 = (int)$d['AT'];
        $reg2 = (int)$d['AU'];
    }

    $predlz = isset($d['BG']) || in_array($ac, [6, 7, 10, 11], true);

    if ($ab === 3) {
        $stav = 'FT';
    } else {
        $stav = match ($ac) {
            14 => 'P1', 15 => 'P2', 16 => 'P3', 46 => 'BT', 6 => 'OT', 7 => 'SO',
            default => isset($d['BG']) ? 'OT' : (isset($d['BE']) ? 'P3' : (isset($d['BC']) ? 'P2' : 'P1')),
        };
    }

    return [
        'ls_score1' => $reg1,
        'ls_score2' => $reg2,
        'ls_final1' => $predlz ? $i('AG') : null,
        'ls_final2' => $predlz ? $i('AH') : null,
        'ls_status' => $stav,
    ];
}

// Aktualizuje ls_* zapasov jednej hokejovej sutaze. Vracia popis pre heartbeat.
function hokej_livescore(PDO $pdo, array $HS): string {
    $S = $HS['schema'];

    // Sledovane: od 5 min pred zaciatkom do 5 h po nom, kym nie su skoncene.
    $games = $pdo->query("
        SELECT g.id, g.game_number, g.team1, g.team2, g.flashscore_url, g.ls_status,
               t1.api_name AS api1, t2.api_name AS api2
          FROM {$S}.games g
          JOIN {$S}.teams t1 ON t1.code = g.team1
          JOIN {$S}.teams t2 ON t2.code = g.team2
         WHERE g.flashscore_url IS NOT NULL
           AND g.status <> 'finished'
           AND (g.ls_status IS NULL OR g.ls_status <> 'FT')
           AND g.starts_at BETWEEN NOW() - INTERVAL '5 hours' AND NOW() + INTERVAL '5 minutes'
         ORDER BY g.starts_at")->fetchAll();

    if (!$games) return 'ziadny zapas prave nebezi';

    $feed = hokej_fs_feed();
    if (!$feed) return 'CHYBA: feed Flashscore sa nepodarilo nacitat';

    $upd = $pdo->prepare("
        UPDATE {$S}.games
           SET ls_score1 = :s1, ls_score2 = :s2, ls_final1 = :f1, ls_final2 = :f2,
               ls_status = :st, ls_updated_at = :cas,
               ls_requests_actual = ls_requests_actual + 1
         WHERE id = :id");

    $zapisane = 0;
    $chyby    = [];
    foreach ($games as $g) {
        $mid = hokej_fs_mid($g['flashscore_url']);
        $d   = $mid ? ($feed[$mid] ?? null) : null;
        if (!$d) { $chyby[] = "#{$g['game_number']} nie je vo feede"; continue; }

        $st = hokej_fs_stav($d);
        if ($st === null) continue;                    // este nezacal

        // Flashscore moze mat domacich a hosti opacne ako rozpis.
        $obratene = ($d['AE'] ?? '') === $g['api2'] && ($d['AF'] ?? '') === $g['api1'];
        if ($obratene) {
            [$st['ls_score1'], $st['ls_score2']] = [$st['ls_score2'], $st['ls_score1']];
            [$st['ls_final1'], $st['ls_final2']] = [$st['ls_final2'], $st['ls_final1']];
        }

        $upd->execute([
            ':s1' => $st['ls_score1'], ':s2' => $st['ls_score2'],
            ':f1' => $st['ls_final1'], ':f2' => $st['ls_final2'],
            ':st' => $st['ls_status'],
            // Stlpec je bez casovej zony; aplikacia v nom drzi UTC.
            ':cas' => gmdate('Y-m-d H:i:s'),
            ':id' => $g['id'],
        ]);
        $zapisane++;
    }

    return "aktualizovanych $zapisane z " . count($games)
         . ($chyby ? ' — ' . implode(', ', $chyby) : '');
}
