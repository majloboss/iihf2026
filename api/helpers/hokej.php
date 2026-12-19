<?php
// Hokejove sutaze zdielaju jeden kod — povodne napisany pre IIHF 2026.
// Kazda hokejova sutaz ma vlastnu schemu s rovnakymi tabulkami (teams, games,
// tips, scoring_config, group_standings, livescore_daily). Ktoru schemu
// endpoint pouzije, urcuje sutaz:
//   1. parameter ?competition_id=X, ak ho volanie posiela,
//   2. inak aktivna sutaz pouzivatela (admin.users.active_competition_id),
//   3. inak IIHF 2026 — tak sa endpointy spravali pred pridanim dalsich sutazi.
//
// Novu hokejovu sutaz staci doplnit do HOKEJ_SCHEMY a vytvorit jej schemu.

const HOKEJ_SCHEMY = [
    'iihf2026' => 'iihf2026',
    'wjc2027'  => 'wjc2027',
];

function hokej_je_slug(?string $slug): bool {
    return isset(HOKEJ_SCHEMY[$slug ?? '']);
}

// Schema pre slug; pre nehokejovy alebo neznamy slug IIHF 2026.
function hokej_schema_slug(?string $slug): string {
    return HOKEJ_SCHEMY[$slug ?? ''] ?? 'iihf2026';
}

// Hokejova sutaz, s ktorou endpoint pracuje: ['id' => int, 'slug' => string, 'schema' => string]
function hokej_sutaz(PDO $pdo, ?int $userId = null): array {
    static $cache = [];

    $cid = isset($_GET['competition_id']) ? (int)$_GET['competition_id'] : 0;
    $key = $cid . '|' . ($userId ?? 0);
    if (isset($cache[$key])) return $cache[$key];

    $row = null;
    if ($cid) {
        $st = $pdo->prepare('SELECT id, slug FROM admin.competitions WHERE id = ?');
        $st->execute([$cid]);
        $row = $st->fetch() ?: null;
    }
    if ((!$row || !hokej_je_slug($row['slug'])) && $userId) {
        $st = $pdo->prepare('SELECT c.id, c.slug FROM admin.users u
                               JOIN admin.competitions c ON c.id = u.active_competition_id
                              WHERE u.id = ?');
        $st->execute([$userId]);
        $row = $st->fetch() ?: null;
    }
    if (!$row || !hokej_je_slug($row['slug'])) {
        $row = $pdo->query("SELECT id, slug FROM admin.competitions WHERE slug = 'iihf2026'")->fetch()
            ?: ['id' => 1, 'slug' => 'iihf2026'];
    }

    return $cache[$key] = [
        'id'     => (int)$row['id'],
        'slug'   => $row['slug'],
        'schema' => hokej_schema_slug($row['slug']),
    ];
}

// Vsetky hokejove sutaze, ktore maju v DB riadok a existujucu schemu —
// pre crony, ktore prechadzaju vsetky sutaze naraz.
function hokej_vsetky_sutaze(PDO $pdo): array {
    $out = [];
    $st = $pdo->query("SELECT c.id, c.slug FROM admin.competitions c
                        WHERE c.sport = 'hockey' AND c.is_active = TRUE ORDER BY c.id");
    foreach ($st->fetchAll() as $r) {
        if (!hokej_je_slug($r['slug'])) continue;
        $schema = hokej_schema_slug($r['slug']);
        $ex = $pdo->prepare('SELECT 1 FROM information_schema.schemata WHERE schema_name = ?');
        $ex->execute([$schema]);
        if (!$ex->fetchColumn()) continue;
        $out[] = ['id' => (int)$r['id'], 'slug' => $r['slug'], 'schema' => $schema];
    }
    return $out;
}
