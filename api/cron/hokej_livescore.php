<?php
// Priebezne vysledky hokejovych sutazi z Flashscore (MS U20 2027, ...).
// Spusta ho run.php (notifikacny cron, kazdych 5 minut) — netreba novy cron.
// Samostatne: php api/cron/hokej_livescore.php
//
// IIHF 2026 sem nepatri: ma vlastny livescore cez api-sports (livescore_poll.php)
// a zapasy nema prepojene na Flashscore.

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../helpers/db.php';
require_once __DIR__ . '/../helpers/hokej.php';
require_once __DIR__ . '/../helpers/hokej_livescore_fn.php';
require_once __DIR__ . '/../helpers/cron_heartbeat.php';

// Cez web iba s tokenom — run.php ho dostava v URL, takze vkladany skript ho vidi tiez.
if (PHP_SAPI !== 'cli' && (!defined('CRON_SECRET') || ($_GET['token'] ?? '') !== CRON_SECRET)) {
    http_response_code(403);
    exit('Forbidden');
}

$hlPdo = db();
foreach (hokej_vsetky_sutaze($hlPdo) as $hlSutaz) {
    if ($hlSutaz['slug'] === 'iihf2026') continue;
    $hlVysledok = hokej_livescore($hlPdo, $hlSutaz);
    cron_beh($hlSutaz['slug'] . '_livescore', $hlVysledok);
    echo "{$hlSutaz['slug']} livescore: $hlVysledok\n";
}
