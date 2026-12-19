import { useState, useEffect, useRef } from 'react';
import { getGames } from '../../api/games';
import { updateGame, getAdminGameTips, recalcPoints } from '../../api/admin';
import gStyles from '../user/Games.module.css';
import styles from './AdminResults.module.css';
import { flashscoreSk } from '../../utils/flashscore';

const PHASE_LABEL = { A: 'Skupina A', B: 'Skupina B', REL: 'O zostup', QF: 'Štvrťfinále', SF: 'Semifinále', BRONZE: 'O bronz', GOLD: 'Finále' };
const PHASE_BTN   = { all: 'ALL', A: 'A', B: 'B', REL: 'REL', QF: 'QF', SF: 'SF', BRONZE: 'BR', GOLD: 'F' };
const FLAG_URL    = code => `/flags/team_flag_${code?.toLowerCase()}.png`;
const isLsLive    = ls => ls && ls !== 'NS' && ls !== 'FT';
const calcLivePoints = (t1, t2, g) => {
    const s1 = g.ls_final1 != null ? +g.ls_final1 : (g.ls_score1 != null ? +g.ls_score1 : null);
    const s2 = g.ls_final2 != null ? +g.ls_final2 : (g.ls_score2 != null ? +g.ls_score2 : null);
    if (s1 == null || s2 == null || t1 == null || t2 == null) return null;
    const n1 = +t1, n2 = +t2;
    const isPlayoff = ['QF','SF','BRONZE','GOLD'].includes(g.phase);
    const winPts = isPlayoff ? 5 : 3;
    const rw = s1 > s2 ? 1 : s1 < s2 ? -1 : 0;
    const tw = n1 > n2 ? 1 : n1 < n2 ? -1 : 0;
    return (tw === rw ? winPts : 0) + (n1 === s1 ? 1 : 0) + (n2 === s2 ? 1 : 0);
};
const formatLsAge = iso => {
    if (!iso) return null;
    const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (mins < 1) return 'práve teraz';
    if (mins === 1) return 'pred 1 min';
    return `pred ${mins} min`;
};
const dayKey = (iso) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};

function effectiveStatus(game) {
    if (game.status === 'finished') return 'finished';
    if (Date.now() >= new Date(game.starts_at).getTime()) return 'live';
    return 'scheduled';
}

function formatDateTime(iso) {
    const d = new Date(iso);
    return d.toLocaleDateString('sk-SK', { weekday: 'short', day: '2-digit', month: '2-digit' })
        + ' ' + d.toLocaleTimeString('sk-SK', { hour: '2-digit', minute: '2-digit' });
}

function TeamBlock({ code, isLeft }) {
    return (
        <div className={`${gStyles.team} ${isLeft ? gStyles.teamLeft : gStyles.teamRight}`}>
            {code
                ? <><img className={gStyles.flag} src={FLAG_URL(code)} alt={code} onError={e => e.target.style.display='none'} /><span className={gStyles.teamCode}>{code}</span></>
                : <span className={gStyles.teamCode}>TBD</span>}
        </div>
    );
}

function TipsPanel({ gameId, isFinished, game }) {
    const [tips,    setTips]    = useState(null);
    const [loading, setLoading] = useState(false);
    const [err,     setErr]     = useState('');

    useEffect(() => {
        setLoading(true);
        getAdminGameTips(gameId)
            .then(setTips)
            .catch(e => setErr(e.message))
            .finally(() => setLoading(false));
    }, [gameId]);

    if (loading) return <div className={styles.tipsLoading}>Načítavam tipy…</div>;
    if (err)     return <div className={styles.tipsErr}>{err}</div>;
    if (!tips || tips.length === 0) return <div className={styles.tipsEmpty}>Žiadne tipy</div>;

    return (
        <table className={styles.tipsTable}>
            <thead>
                <tr>
                    <th>Hráč</th>
                    <th>Tip</th>
                    <th>Body</th>
                    <th>Čas tipu</th>
                </tr>
            </thead>
            <tbody>
                {tips.map(t => {
                    const livePts = !isFinished && game && isLsLive(game.ls_status)
                        ? calcLivePoints(t.tip1, t.tip2, game)
                        : null;
                    return (
                    <tr key={t.user_id} className={t.tip1 == null ? styles.tipRowUntipped : ''}>
                        <td className={styles.tipUser}>
                            {t.avatar
                                ? <img src={t.avatar} className={styles.tipAvatar} alt="" />
                                : <span className={styles.tipAvatarPh}>{t.username[0].toUpperCase()}</span>}
                            {t.username}
                        </td>
                        <td className={styles.tipScore}>{t.tip1 != null ? `${t.tip1}:${t.tip2}` : '—'}</td>
                        <td className={livePts != null ? styles.tipPtsLive : styles.tipPts}>
                            {livePts != null ? `+${livePts}b` : (t.points != null ? `+${t.points}b` : '—')}
                        </td>
                        <td className={styles.tipTime}>{t.updated_at ? new Date(t.updated_at).toLocaleString('sk-SK') : '—'}</td>
                    </tr>
                    );
                })}
            </tbody>
        </table>
    );
}

function ResultCard({ game: initGame }) {
    const initEff = effectiveStatus(initGame);
    // s1/s2 = zobrazovaný výsledok (final ak OT, inak regulation)
    const initOT  = initGame.final1 != null;
    const [game,     setGame]     = useState(initGame);
    const [s1,       setS1]       = useState(initOT ? String(initGame.final1) : (initGame.score1 != null ? String(initGame.score1) : ''));
    const [s2,       setS2]       = useState(initOT ? String(initGame.final2) : (initGame.score2 != null ? String(initGame.score2) : ''));
    const [isOT,     setIsOT]     = useState(initOT);
    const [status,   setStatus]   = useState(initEff);
    const [saving,   setSaving]   = useState(false);
    const [saved,    setSaved]    = useState(false);
    const [err,      setErr]      = useState('');
    const [open,     setOpen]     = useState(false);

    const initLsOT = initGame.ls_final1 != null;
    const [ls1,      setLs1]      = useState(initLsOT ? String(initGame.ls_final1) : (initGame.ls_score1 != null ? String(initGame.ls_score1) : '0'));
    const [ls2,      setLs2]      = useState(initLsOT ? String(initGame.ls_final2) : (initGame.ls_score2 != null ? String(initGame.ls_score2) : '0'));
    const [lsOT,     setLsOT]     = useState(initLsOT);
    const [lsSaving, setLsSaving] = useState(false);
    const [lsSaved,  setLsSaved]  = useState(false);
    const [lsErr,    setLsErr]    = useState('');

    const started = initEff !== 'scheduled';
    const canEdit = status === 'finished';

    const hasLS = game.ls_score1 != null;
    const lsDisplay = game.ls_final1 != null
        ? `${game.ls_final1}:${game.ls_final2}`
        : (game.ls_score1 != null ? `${game.ls_score1}:${game.ls_score2}` : null);

    const handleTakeLS = () => {
        const hasOT = game.ls_final1 != null;
        setS1(hasOT ? String(game.ls_final1) : String(game.ls_score1 ?? ''));
        setS2(hasOT ? String(game.ls_final2) : String(game.ls_score2 ?? ''));
        setIsOT(hasOT);
        setStatus('finished');
    };

    // Porovnanie voči uloženému stavu
    const savedS1 = initOT ? (game.final1 != null ? String(game.final1) : '') : (game.score1 != null ? String(game.score1) : '');
    const savedS2 = initOT ? (game.final2 != null ? String(game.final2) : '') : (game.score2 != null ? String(game.score2) : '');
    const dirty = status !== effectiveStatus(game) ||
        (canEdit && (s1 !== savedS1 || s2 !== savedS2 || isOT !== (game.final1 != null)));

    const saveLs = async () => {
        if (ls1 === '' || ls2 === '') { setLsErr('Zadaj oba góly'); return; }
        const v1 = parseInt(ls1), v2 = parseInt(ls2);
        if (lsOT && v1 === v2) { setLsErr('Po predĺžení musí byť víťaz'); return; }
        if (lsOT && Math.abs(v1 - v2) !== 1) { setLsErr('Po predĺžení rozdiel musí byť 1 gól'); return; }
        setLsSaving(true); setLsErr(''); setLsSaved(false);
        const payload = lsOT
            ? { ls_score1: Math.min(v1,v2), ls_score2: Math.min(v1,v2), ls_final1: v1, ls_final2: v2, ls_status: 'MANUAL' }
            : { ls_score1: v1, ls_score2: v2, ls_final1: null, ls_final2: null, ls_status: 'MANUAL' };
        try {
            await updateGame(game.id, payload);
            setGame(g => ({ ...g, ...payload, ls_updated_at: new Date().toISOString() }));
            setLsSaved(true);
            setTimeout(() => setLsSaved(false), 2000);
        } catch (e) { setLsErr(e.message); }
        finally { setLsSaving(false); }
    };

    const save = async () => {
        if (canEdit && (s1 === '' || s2 === '')) { setErr('Zadaj oba góly'); return; }
        const v1 = parseInt(s1), v2 = parseInt(s2);
        if (isOT && v1 === v2) { setErr('Po predĺžení musí byť víťaz (nie remíza)'); return; }
        if (isOT && Math.abs(v1 - v2) !== 1) { setErr('Po predĺžení môže byť rozdiel iba 1 gól'); return; }
        setSaving(true); setErr(''); setSaved(false);
        // Ak OT: regulárne = loser:loser, final = zadaný výsledok
        const reg = isOT ? Math.min(v1, v2) : null;
        const payload = {
            status,
            score1: canEdit ? (isOT ? reg  : v1)   : null,
            score2: canEdit ? (isOT ? reg  : v2)   : null,
            final1: canEdit && isOT ? v1 : null,
            final2: canEdit && isOT ? v2 : null,
        };
        try {
            await updateGame(game.id, payload);
            setGame(g => ({ ...g, ...payload }));
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
            if (open) { setOpen(false); setTimeout(() => setOpen(true), 100); }
        } catch (e) { setErr(e.message); }
        finally { setSaving(false); }
    };

    return (
        <div className={`${gStyles.card} ${status === 'finished' ? gStyles.cardFinished : status === 'live' ? styles.cardLive : ''}`}>
            {/* Header: skupina, číslo, dátum+čas */}
            <div className={styles.cardHead}>
                <span className={styles.cardMeta}>{PHASE_LABEL[game.phase] || game.phase} • Zápas {game.game_number}</span>
                <span className={styles.cardMeta}>{formatDateTime(game.starts_at)}</span>
            </div>
            {/* Zápas */}
            <div className={gStyles.matchRow}>
                <TeamBlock code={game.team1} isLeft />
                <div className={gStyles.vs}>
                    {status === 'live'
                        ? <span className={gStyles.live}>LIVE</span>
                        : status === 'finished' && game.score1 != null
                            ? <span className={styles.result}>
                                {game.final1 != null && game.score1 === game.score2
                                    ? <>{game.final1}:{game.final2} <span className={styles.resultOT}>(predĺženie)</span></>
                                    : <>{game.score1}:{game.score2}</>}
                              </span>
                            : 'vs'}
                </div>
                <TeamBlock code={game.team2} />
            </div>

            <div className={styles.cardVenue}>
                <span>{game.venue}</span>
                {game.flashscore_url && (
                    <a href={flashscoreSk(game.flashscore_url)} target="_blank" rel="noopener noreferrer"
                        className={gStyles.fsLink} title="Sledovať na FlashScore" style={{ marginLeft: 8 }}>
                        <img src="/flashscore.png" alt="FlashScore" className={gStyles.fsIcon} />
                    </a>
                )}
            </div>

            {/* Live score bar */}
            {hasLS && status !== 'finished' && (
                <div className={styles.liveBar}>
                    {isLsLive(game.ls_status) && <span className={styles.lsBadge}>LIVE</span>}
                    <span className={styles.liveScore}>
                        {lsDisplay}
                        {game.ls_final1 != null && <span className={styles.lsOT}> (pp)</span>}
                    </span>
                    <span className={styles.lsTime}>{formatLsAge(game.ls_updated_at)}</span>
                </div>
            )}

            {/* Manuálny livescore vstup */}
            {started && status !== 'finished' && (
                <div className={styles.lsManualBlock}>
                    <span className={styles.lsManualLabel}>Manuálny live:</span>
                    <div className={styles.lsManualRow}>
                        <input type="number" min="0" max="30" value={ls1} onChange={e => setLs1(e.target.value)} className={styles.scoreIn} />
                        <span className={styles.colon}>:</span>
                        <input type="number" min="0" max="30" value={ls2} onChange={e => setLs2(e.target.value)} className={styles.scoreIn} />
                        <label className={styles.otCheck}>
                            <input type="checkbox" checked={lsOT} onChange={e => setLsOT(e.target.checked)} />
                            pp
                        </label>
                        <button className={styles.btnSaveLs} onClick={saveLs} disabled={lsSaving}>
                            {lsSaving ? '…' : lsSaved ? '✓' : 'Uložiť live'}
                        </button>
                        {lsErr && <span className={styles.errMsg}>{lsErr}</span>}
                    </div>
                </div>
            )}

            {/* Editácia stavu a skóre */}
            {started && (
                <div className={styles.editBlock}>
                    <div className={styles.editRow}>
                        <select value={status} onChange={e => setStatus(e.target.value)} className={styles.statusSel}
                            style={{ color: status === 'finished' ? '#28a745' : status === 'live' ? '#dc3545' : '#888' }}>
                            <option value="scheduled">Plánovaný</option>
                            <option value="live">Prebieha</option>
                            <option value="finished">Odohraný</option>
                        </select>
                        {canEdit && (
                            <div className={styles.scoreBox}>
                                <input type="number" min="0" max="30" value={s1} onChange={e => setS1(e.target.value)} className={styles.scoreIn} />
                                <span className={styles.colon}>:</span>
                                <input type="number" min="0" max="30" value={s2} onChange={e => setS2(e.target.value)} className={styles.scoreIn} />
                            </div>
                        )}
                        {canEdit && (
                            <label className={styles.otCheck}>
                                <input type="checkbox" checked={isOT} onChange={e => setIsOT(e.target.checked)} />
                                Po predĺžení
                            </label>
                        )}
                        <button className={styles.btnSave} onClick={save} disabled={saving || !dirty}>
                            {saving ? '…' : saved ? '✓' : 'Uložiť'}
                        </button>
                        {hasLS && status !== 'finished' && (
                            <button className={styles.btnTakeLS} onClick={handleTakeLS}>
                                ↙ Prevziať Livescore
                            </button>
                        )}
                        {err && <span className={styles.errMsg}>{err}</span>}
                    </div>
                </div>
            )}

            {/* Request counter */}
            {game.ls_requests_actual > 0 && (
                <div className={styles.lsReqs}>
                    Livescore: {game.ls_requests_actual}{game.ls_requests_expected ? ` / ${game.ls_requests_expected}` : ''} req
                    {game.ls_updated_at && ` • ${new Date(game.ls_updated_at).toLocaleTimeString('sk-SK', { hour: '2-digit', minute: '2-digit' })}`}
                </div>
            )}

            {/* Tipy všetkých hráčov */}
            <button className={styles.toggleTips} onClick={() => setOpen(o => !o)}>
                {open ? '▲ Skryť tipy' : '▼ Tipy hráčov'}
            </button>
            {open && <TipsPanel gameId={game.id} isFinished={status === 'finished'} game={game} />}
        </div>
    );
}

// REL (zápas o zostup) má iba MS U20 — tlačidlo sa ukáže, len ak taký zápas je.
const PHASES = ['all', 'A', 'B', 'REL', 'QF', 'SF', 'BRONZE', 'GOLD'];

export default function AdminResults() {
    const [games,        setGames]        = useState([]);
    const [loading,      setLoading]      = useState(true);
    const [error,        setError]        = useState('');
    const [phase,        setPhase]        = useState('all');
    const [selectedDay,  setSelectedDay]  = useState(() => dayKey(new Date().toISOString()));
    const [selectedTeam, setSelectedTeam] = useState(null);
    const [recalcing,    setRecalcing]    = useState(false);
    const [recalcMsg,    setRecalcMsg]    = useState('');
    const calContainer = useRef(null);
    const todayCalBtn  = useRef(null);

    const handleRecalc = async () => {
        setRecalcing(true); setRecalcMsg('');
        try {
            const r = await recalcPoints();
            setRecalcMsg(`✓ Prepočítané: ${r.games_processed} zápasov, ${r.tips_updated} tipov`);
        } catch (e) { setRecalcMsg(`Chyba: ${e.message}`); }
        finally { setRecalcing(false); }
    };

    useEffect(() => {
        getGames()
            .then(data => {
                setGames(data);
                // Dnešok, ak sa v ten deň hrá; inak najbližší hrací deň; po turnaji všetko.
                const dnes = dayKey(new Date().toISOString());
                const dni  = [...new Set(data.map(g => dayKey(g.starts_at)))].sort();
                setSelectedDay(dni.includes(dnes) ? dnes : (dni.find(d => d > dnes) ?? null));
                setLoading(false);
            })
            .catch(e   => { setError(e.message); setLoading(false); });
    }, []);

    useEffect(() => {
        if (!todayCalBtn.current || !calContainer.current) return;
        const c = calContainer.current;
        const b = todayCalBtn.current;
        c.scrollLeft = b.offsetLeft - c.offsetWidth / 2 + b.offsetWidth / 2;
    }, [games]);

    const todayK   = dayKey(new Date().toISOString());
    const allDays  = [...new Set(games.map(g => dayKey(g.starts_at)))].sort();
    const allTeams = [...new Set(games.flatMap(g => [g.team1, g.team2]).filter(Boolean))].sort();

    const filtered = games
        .filter(g => phase === 'all' || g.phase === phase)
        .filter(g => !selectedDay  || dayKey(g.starts_at) === selectedDay)
        .filter(g => !selectedTeam || g.team1 === selectedTeam || g.team2 === selectedTeam)
        .slice().sort((a, b) => a.game_number - b.game_number);

    const byDate = {};
    filtered.forEach(g => {
        const d = new Date(g.starts_at).toLocaleDateString('sk-SK', { weekday:'long', day:'2-digit', month:'2-digit', year:'numeric' });
        if (!byDate[d]) byDate[d] = [];
        byDate[d].push(g);
    });

    const phaseBtnClass = (p) => {
        const base = p === 'QF' || p === 'SF' ? [gStyles.pBtn, gStyles.pPlayoff]
                   : p === 'BRONZE'            ? [gStyles.pBtn, gStyles.pBronze]
                   : p === 'GOLD'              ? [gStyles.pBtn, gStyles.pGold]
                   : [gStyles.pBtn, gStyles.pGroup];
        const active = p === 'QF' || p === 'SF' ? gStyles.pPlayoffOn
                     : p === 'BRONZE'            ? gStyles.pBronzeOn
                     : p === 'GOLD'              ? gStyles.pGoldOn
                     : gStyles.pGroupOn;
        return [...base, phase === p ? active : ''].join(' ');
    };

    if (loading) return <p>Načítavam…</p>;
    if (error)   return <p style={{color:'red'}}>Chyba: {error}</p>;

    return (
        <div className={gStyles.wrap} style={{maxWidth:700}}>
            <div className={gStyles.topBar}>
                <h2>Výsledky</h2>
                <div className={gStyles.filters}>
                    {PHASES.filter(p => p !== 'REL' || games.some(g => g.phase === 'REL')).map(p => (
                        <button key={p}
                            onClick={() => setPhase(p)}
                            className={phaseBtnClass(p)}>
                            {PHASE_BTN[p]}
                        </button>
                    ))}
                </div>
            </div>

            {/* Kalendár */}
            <div className={gStyles.calRow} ref={calContainer}>
                {allDays.map(dk => {
                    const d        = new Date(dk + 'T12:00:00');
                    const isToday  = dk === todayK;
                    const isActive = dk === selectedDay;
                    return (
                        <button
                            key={dk}
                            ref={isToday ? todayCalBtn : null}
                            className={`${gStyles.calDay} ${isToday ? gStyles.calDayToday : ''} ${isActive ? gStyles.calDayActive : ''}`}
                            onClick={() => setSelectedDay(selectedDay === dk ? null : dk)}
                        >
                            <span className={gStyles.calDayWeekday}>
                                {d.toLocaleDateString('sk-SK', { weekday: 'short' })}
                            </span>
                            <span className={gStyles.calDayNum}>{d.getDate()}</span>
                            <span className={gStyles.calDayMonth}>{d.getMonth() + 1}.</span>
                        </button>
                    );
                })}
            </div>

            {/* Vlajky tímov */}
            {allTeams.length > 0 && (
                <>
                <div className={gStyles.flagsRow}>
                    {allTeams.map(team => (
                        <button
                            key={team}
                            className={`${gStyles.flagBtn} ${selectedTeam === team ? gStyles.flagBtnActive : ''}`}
                            onClick={() => setSelectedTeam(selectedTeam === team ? null : team)}
                        >
                            <img className={gStyles.flagImg} src={FLAG_URL(team)} alt={team}
                                onError={e => e.target.style.display='none'} />
                            <span className={gStyles.flagCode}>{team}</span>
                        </button>
                    ))}
                </div>
                <div className={styles.recalcRow}>
                    <button className={styles.btnRecalc} onClick={handleRecalc} disabled={recalcing}>
                        {recalcing ? '…' : '↺ Prepočítať body'}
                    </button>
                    {recalcMsg && <span className={recalcMsg.startsWith('✓') ? styles.recalcOk : styles.recalcErr}>{recalcMsg}</span>}
                </div>
                </>
            )}

            {Object.keys(byDate).length === 0
                ? <p className={gStyles.empty}>Žiadne zápasy</p>
                : Object.entries(byDate).map(([date, dayGames]) => (
                    <div key={date} className={gStyles.dayGroup}>
                        <div className={gStyles.dayHeader}>{date}</div>
                        {dayGames.map(g => <ResultCard key={g.id} game={g} />)}
                    </div>
                ))}
        </div>
    );
}
