<?php
// GET /v1/admin/standings?competition_id=X  — tabuľky všetkých skupín
require_admin();
$pdo = db();

$cid = isset($_GET['competition_id']) ? (int)$_GET['competition_id'] : null;

$slug = 'iihf2026';
if ($cid) {
    $cs = $pdo->prepare("SELECT slug FROM admin.competitions WHERE id = ?");
    $cs->execute([$cid]);
    $slug = $cs->fetchColumn() ?: 'iihf2026';
}

if ($slug === 'ucl2026') {
    $tipsJoin = "LEFT JOIN \"lm2026-27\".tips t ON t.user_id = u.id AND t.points_earned IS NOT NULL";
    $ptsCol   = "t.points_earned";
} elseif ($slug === 'fifa2026') {
    $tipsJoin = "LEFT JOIN fifa2026.tips t ON t.user_id = u.id AND t.points_earned IS NOT NULL";
    $ptsCol   = "t.points_earned";
} else {
    // Hokej: IIHF 2026, MS U20 2027, ... — kazda sutaz vo vlastnej scheme
    $hs = hokej_schema_slug($slug);
    $tipsJoin = "LEFT JOIN {$hs}.tips t ON t.user_id = u.id AND t.points IS NOT NULL";
    $ptsCol   = "t.points";
}

$compFilter = $cid ? "WHERE fg.competition_id = :cid" : "";
$params = $cid ? [':cid' => $cid] : [];

$sql = "
    SELECT fg.id AS group_id, fg.name AS group_name, fg.description AS group_description,
           u.id AS user_id, u.username, u.avatar,
           COALESCE(SUM($ptsCol), 0)                AS total_points,
           COUNT($ptsCol)                            AS scored_tips,
           COUNT(CASE WHEN $ptsCol = 7 THEN 1 END)  AS pts7,
           COUNT(CASE WHEN $ptsCol = 6 THEN 1 END)  AS pts6,
           COUNT(CASE WHEN $ptsCol = 5 THEN 1 END)  AS pts5,
           COUNT(CASE WHEN $ptsCol = 4 THEN 1 END)  AS pts4,
           COUNT(CASE WHEN $ptsCol = 3 THEN 1 END)  AS pts3,
           COUNT(CASE WHEN $ptsCol = 2 THEN 1 END)  AS pts2,
           COUNT(CASE WHEN $ptsCol = 1 THEN 1 END)  AS pts1,
           COUNT(CASE WHEN $ptsCol = 0 THEN 1 END)  AS pts0
    FROM admin.friend_groups fg
    JOIN admin.group_members gm ON gm.group_id = fg.id
    JOIN admin.users u ON u.id = gm.user_id
    $tipsJoin
    " . ($cid ? "WHERE fg.competition_id = :cid AND gm.status = 'accepted'" : "WHERE gm.status = 'accepted'") . "
    GROUP BY fg.id, fg.name, u.id, u.username, u.avatar
    ORDER BY fg.name, total_points DESC, pts7 DESC, pts6 DESC, pts5 DESC,
             pts4 DESC, pts3 DESC, pts2 DESC, pts1 DESC, u.username
";

$rows = $pdo->prepare($sql);
$rows->execute($params);

$groups = [];
foreach ($rows->fetchAll() as $r) {
    $gid = $r['group_id'];
    if (!isset($groups[$gid])) {
        $groups[$gid] = ['id' => $gid, 'name' => $r['group_name'], 'description' => $r['group_description'], 'members' => []];
    }
    $groups[$gid]['members'][] = [
        'user_id'     => (int)$r['user_id'],
        'username'    => $r['username'],
        'avatar'      => $r['avatar'],
        'total_points'=> (int)$r['total_points'],
        'scored_tips' => (int)$r['scored_tips'],
        'pts7' => (int)$r['pts7'], 'pts6' => (int)$r['pts6'],
        'pts5' => (int)$r['pts5'], 'pts4' => (int)$r['pts4'],
        'pts3' => (int)$r['pts3'], 'pts2' => (int)$r['pts2'],
        'pts1' => (int)$r['pts1'], 'pts0' => (int)$r['pts0'],
    ];
}

// Globálna tabuľka — všetci aktívni tipéri (akoby jedna spoločná skupina)
$globalSql = "
    SELECT u.id AS user_id, u.username, u.avatar,
           COALESCE(SUM($ptsCol), 0)                AS total_points,
           COUNT($ptsCol)                            AS scored_tips,
           COUNT(CASE WHEN $ptsCol = 7 THEN 1 END)  AS pts7,
           COUNT(CASE WHEN $ptsCol = 6 THEN 1 END)  AS pts6,
           COUNT(CASE WHEN $ptsCol = 5 THEN 1 END)  AS pts5,
           COUNT(CASE WHEN $ptsCol = 4 THEN 1 END)  AS pts4,
           COUNT(CASE WHEN $ptsCol = 3 THEN 1 END)  AS pts3,
           COUNT(CASE WHEN $ptsCol = 2 THEN 1 END)  AS pts2,
           COUNT(CASE WHEN $ptsCol = 1 THEN 1 END)  AS pts1,
           COUNT(CASE WHEN $ptsCol = 0 THEN 1 END)  AS pts0
    FROM admin.users u
    $tipsJoin
    WHERE u.is_active = TRUE AND u.role = 'user'
    GROUP BY u.id, u.username, u.avatar
    ORDER BY total_points DESC, pts7 DESC, pts6 DESC, pts5 DESC,
             pts4 DESC, pts3 DESC, pts2 DESC, pts1 DESC, u.username
";
$globalMembers = [];
foreach ($pdo->query($globalSql)->fetchAll() as $r) {
    $globalMembers[] = [
        'user_id'     => (int)$r['user_id'],
        'username'    => $r['username'],
        'avatar'      => $r['avatar'],
        'total_points'=> (int)$r['total_points'],
        'scored_tips' => (int)$r['scored_tips'],
        'pts7' => (int)$r['pts7'], 'pts6' => (int)$r['pts6'],
        'pts5' => (int)$r['pts5'], 'pts4' => (int)$r['pts4'],
        'pts3' => (int)$r['pts3'], 'pts2' => (int)$r['pts2'],
        'pts1' => (int)$r['pts1'], 'pts0' => (int)$r['pts0'],
    ];
}

$result = array_values($groups);
array_unshift($result, ['id' => 0, 'name' => '🌍 Všetci tipéri', 'members' => $globalMembers, 'global' => true]);

json_ok($result);
