// Odkaz na detail zápasu na slovenskom Flashscore.
//
// Livescore číta anglické feedy a niektoré súťaže (UCL, MS U20) majú v DB
// anglické odkazy flashscore.com/match/…?mid=ID. Používateľ má však detail
// vidieť po slovensky. Krátky tvar flashscore.sk/zapas/ID/ stránka sama
// presmeruje na plný slovenský odkaz (overené: 301), takže stačí id zápasu.
//
// Odkaz bez rozpoznateľného id (alebo iný web) sa vráti nezmenený.
export function flashscoreSk(url) {
    if (!url) return url;
    if (!/flashscore\./i.test(url)) return url;
    const m = url.match(/[?&]mid=([A-Za-z0-9]{8})/)
           || url.match(/\/(?:match|zapas)\/([A-Za-z0-9]{8})(?:[/?#]|$)/);
    return m ? `https://www.flashscore.sk/zapas/${m[1]}/` : url;
}
