<?php
// Jednorazove oznamenie o novom turnaji MS U20 2027 vsetkym aktivnym hracom:
// e-mail, push a oznam na Prehlade. Text schvalil organizator 19. 12. 2026.
//
//   .../api/cron/oznam_wjc2027.php?token=<CRON_SECRET>          — iba vypis, nic neposiela
//   .../api/cron/oznam_wjc2027.php?token=<CRON_SECRET>&ostro=1  — odosle
//
// Kazdy hrac dostane e-mail aj push najviac raz: odoslanie sa zapise do
// admin.notification_log (typ oznam_wjc2027 / oznam_wjc2027_push), ktory ma
// jedinecny index (user_id, notif_type). Opakovane spustenie nic nezdvoji.
//
// Na DEV nebezi — aj tam su skutocne e-maily hracov.

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../helpers/db.php';
require_once __DIR__ . '/../helpers/mailer.php';
require_once __DIR__ . '/../helpers/webpush.php';

header('Content-Type: text/plain; charset=utf-8');

if (!defined('CRON_SECRET') || ($_GET['token'] ?? '') !== CRON_SECRET) {
    http_response_code(403);
    exit('Forbidden');
}
if (defined('DB_NAME') && stripos(DB_NAME, 'DEV') !== false) {
    exit("Na DEV sa oznam neposiela (DB " . DB_NAME . ").\n");
}

set_time_limit(300);
$ostro = ($_GET['ostro'] ?? '') === '1';
$pdo   = db();
$vapid = wp_load_vapid();

$cid = (int)$pdo->query("SELECT id FROM admin.competitions WHERE slug = 'wjc2027'")->fetchColumn();
if (!$cid) exit("Sutaz wjc2027 neexistuje.\n");

$TYP      = 'oznam_wjc2027';
$PREDMET  = 'MS v hokeji U20 od 26.12.';   // predponu "Betclub - " doplni mailer
$PUSH     = 'MS v hokeji U20 od 26.12. – prepni súťaž a pridaj sa do skupiny Žijeme hokejom U20 2027';
$TEXT = "v BetClube pribudol nový turnaj – IIHF World Championship U20 2027 "
      . "(Edmonton a Red Deer, 26. 12. 2026 – 5. 1. 2027). Prvý zápas je Česko – Nórsko "
      . "26. 12. o 19:00, Slovensko hrá prvý zápas 27. 12. o 21:30 so Švédskom.\n\n"
      . "Ako sa zapojiť:\n"
      . "1. V menu prepni súťaž na IIHF World Championship U20 2027.\n"
      . "2. Pridaj sa do skupiny Žijeme hokejom U20 2027.\n"
      . "3. Natipuj zápasy – tipovanie sa uzatvára 5 minút pred začiatkom.";

$log = function (int $uid, string $typ) use ($pdo, $cid): void {
    $pdo->prepare("INSERT INTO admin.notification_log (user_id, notif_type, game_id, competition_id)
                   VALUES (?, ?, NULL, ?) ON CONFLICT DO NOTHING")
        ->execute([$uid, $typ, $cid]);
};
$uzBolo = function (int $uid, string $typ) use ($pdo): bool {
    $st = $pdo->prepare("SELECT 1 FROM admin.notification_log
                          WHERE user_id = ? AND notif_type = ? AND game_id IS NULL");
    $st->execute([$uid, $typ]);
    return (bool)$st->fetchColumn();
};

$hraci = $pdo->query("
    SELECT u.id, u.username, u.email,
           EXISTS (SELECT 1 FROM admin.user_push_subscriptions s WHERE s.user_id = u.id) AS ma_push
      FROM admin.users u
     WHERE u.is_active = TRUE AND u.role = 'user'
     ORDER BY u.username")->fetchAll();

$mail = $push = $chyby = 0;
$riadky = [];
foreach ($hraci as $h) {
    $uid = (int)$h['id'];
    $stav = [];

    if (!empty($h['email'])) {
        if ($uzBolo($uid, $TYP)) {
            $stav[] = 'mail uz odisiel';
        } elseif ($ostro) {
            try {
                send_mail_logged($pdo, $h['email'], $PREDMET,
                    "Ahoj {$h['username']},\n\n$TEXT\n\n" . APP_URL . "\n\nBetClub");
                $log($uid, $TYP);
                $mail++; $stav[] = 'mail OK';
            } catch (Throwable $e) {
                $chyby++; $stav[] = 'mail CHYBA: ' . $e->getMessage();
            }
        } else {
            $mail++; $stav[] = 'mail';
        }
    }

    $maPush = $h['ma_push'] === true || $h['ma_push'] === 't' || $h['ma_push'] === 1 || $h['ma_push'] === '1';
    if ($maPush && $vapid) {
        if ($uzBolo($uid, $TYP . '_push')) {
            $stav[] = 'push uz odisiel';
        } elseif ($ostro) {
            try {
                $r = send_push_to_user($pdo, $uid, json_encode([
                    'title' => 'BetClub', 'body' => $PUSH, 'url' => '/profile',
                ]), $vapid);
                if (($r['sent'] ?? 0) > 0) { $log($uid, $TYP . '_push'); $push++; $stav[] = 'push OK'; }
                else { $stav[] = 'push nedorucene'; }
            } catch (Throwable $e) {
                $chyby++; $stav[] = 'push CHYBA: ' . $e->getMessage();
            }
        } else {
            $push++; $stav[] = 'push';
        }
    }

    $riadky[] = sprintf('%-20s %s', $h['username'], $stav ? implode(', ', $stav) : '— bez e-mailu aj pushu (uvidí oznam)');
}

// Oznam na Prehlade — raz, podla textu.
$oznam = "MS v hokeji U20 od 26.12. – " . $TEXT;
// Hlada sa podla zaciatku, nie celeho textu: admin moze v ozname opravit
// preklep a opakovane spustenie by potom vytvorilo druhy.
$ex = $pdo->prepare("SELECT id FROM admin.announcements WHERE body LIKE ?");
$ex->execute(['MS v hokeji U20 od 26.12.%']);
$oznamId = $ex->fetchColumn();
if (!$oznamId && $ostro) {
    $autor = (int)$pdo->query("SELECT id FROM admin.users WHERE username = 'Milo'")->fetchColumn() ?: null;
    $st = $pdo->prepare("INSERT INTO admin.announcements (body, created_by, is_active, show_dashboard)
                         VALUES (?, ?, TRUE, TRUE) RETURNING id");
    $st->execute([$oznam, $autor]);
    $oznamId = $st->fetchColumn();
    $oznamStav = "vytvoreny (id $oznamId)";
} else {
    $oznamStav = $oznamId ? "uz existuje (id $oznamId)" : 'bude vytvoreny';
}

echo ($ostro ? "ODOSLANE" : "SKUSKA — nic sa neposlalo (pridaj &ostro=1)") . "\n";
echo "hracov: " . count($hraci) . " | mail: $mail | push: $push | chyby: $chyby"
   . ($vapid ? '' : ' | VAPID chyba, push sa neposiela') . "\n";
echo "oznam na Prehlade: $oznamStav\n\n";
echo implode("\n", $riadky) . "\n";
