<?php
// GET /v1/games         - zoznam zápasov
// GET /v1/games?id=X   - detail zápasu
$auth = require_auth();
$pdo  = db();
// Schema hokejovej sutaze (IIHF 2026, MS U20 2027, ...) — pozri helpers/hokej.php
$H = hokej_sutaz($pdo, (int)$auth['user_id']);
$S = $H['schema'];

// Skratka kola z ciselnika. Stlpec `phase_id` pridava migracia 075 — kym
// nebezi, appka pouzije stary stlpec `phase`.
$maPhaseId = stlpec_existuje($pdo, $S, 'games', 'phase_id');
$fazaSelect = $maPhaseId
    ? 'g.phase_id, ph.match_stat_code, ph.match_stat_desc, ph.color_code AS phase_color,'
    : 'NULL::int AS phase_id, NULL AS match_stat_code, NULL AS match_stat_desc,
       NULL AS phase_color,';
$fazaJoin = $maPhaseId
    ? 'LEFT JOIN admin.competition_phases ph ON ph.id = g.phase_id'
    : '';


if ($method === 'GET') {
    $id = isset($_GET['id']) ? (int)$_GET['id'] : null;

    if ($id) {
        $stmt = $pdo->prepare("
            SELECT g.*, t.tip1, t.tip2, t.points
            FROM {$S}.games g
            LEFT JOIN {$S}.tips t ON t.game_id = g.id AND t.user_id = :uid
            WHERE g.id = :id
        ");
        $stmt->execute([':uid' => $auth['user_id'], ':id' => $id]);
        $row = $stmt->fetch();
        if (!$row) json_error('Zápas neexistuje', 404);
        json_ok($row);
    }

    try {
        $stmt = $pdo->prepare("
            SELECT g.id, g.game_number, g.phase, g.team1, g.team2,
                   {$fazaSelect}
                   g.starts_at, g.venue, g.score1, g.score2, g.final1, g.final2, g.status,
                   g.flashscore_url,
                   g.ls_score1, g.ls_score2, g.ls_final1, g.ls_final2,
                   g.ls_status, g.ls_updated_at,
                   g.ls_requests_expected, g.ls_requests_actual,
                   t.tip1, t.tip2, t.points
            FROM {$S}.games g
            {$fazaJoin}
            LEFT JOIN {$S}.tips t ON t.game_id = g.id AND t.user_id = :uid
            ORDER BY g.starts_at, g.game_number
        ");
        $stmt->execute([':uid' => $auth['user_id']]);
        $rows = $stmt->fetchAll();
    } catch (PDOException $e) {
        // Fallback - chýbajú niektoré stĺpce (run_014 / run_022 nespustený)
        $stmt = $pdo->prepare("
            SELECT g.id, g.game_number, g.phase, g.team1, g.team2,
                   g.starts_at, g.venue, g.score1, g.score2, g.final1, g.final2, g.status,
                   t.tip1, t.tip2, t.points
            FROM {$S}.games g
            LEFT JOIN {$S}.tips t ON t.game_id = g.id AND t.user_id = :uid
            ORDER BY g.starts_at, g.game_number
        ");
        $stmt->execute([':uid' => $auth['user_id']]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['flashscore_url']      = null;
            $r['ls_score1']           = null;
            $r['ls_score2']           = null;
            $r['ls_final1']           = null;
            $r['ls_final2']           = null;
            $r['ls_status']           = null;
            $r['ls_updated_at']       = null;
            $r['ls_requests_expected'] = null;
            $r['ls_requests_actual']   = null;
        }
        unset($r);
    }
    json_ok($rows);
}

json_error('Method not allowed', 405);
