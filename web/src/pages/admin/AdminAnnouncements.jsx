import { useState, useEffect } from 'react';
import { getAnnouncements, createAnnouncement, updateAnnouncementFlags, updateAnnouncementText } from '../../api/admin';
import styles from './Admin.module.css';

function fmtDate(iso) {
    return new Date(iso).toLocaleString('sk-SK', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    });
}

export default function AdminAnnouncements() {
    const [list,       setList]       = useState([]);
    const [loading,    setLoading]    = useState(true);
    const [text,       setText]       = useState('');
    const [saving,     setSaving]     = useState(false);
    const [err,        setErr]        = useState('');
    const [ok,         setOk]         = useState('');

    // PDO pgsql vracia boolean ako 't'/'f' — reťazec 'f' je v JS pravdivý.
    const naBool = v => v === true || v === 't' || v === '1' || v === 1;
    const normalize = a => ({ ...a,
        is_active: naBool(a.is_active),
        show_dashboard: naBool(a.show_dashboard) });

    useEffect(() => {
        getAnnouncements()
            .then(data => setList(data.map(normalize)))
            .catch(e => setErr(e.message))
            .finally(() => setLoading(false));
    }, []);

    const submit = async () => {
        if (!text.trim()) { setErr('Oznam nesmie byť prázdny'); return; }
        setSaving(true); setErr(''); setOk('');
        try {
            const r = await createAnnouncement(text.trim());
            setList(prev => [
                { ...r, body: text.trim(), is_active: true, show_dashboard: true },
                ...prev,
            ]);
            setText('');
            setOk('Oznam bol pridaný.');
        } catch (e) { setErr(e.message); }
        finally { setSaving(false); }
    };

    // Rozpracovane zmeny checkboxov, kym sa neulozia. Bez toho by kazde
    // kliknutie islo na server samostatne a omylom zaskrtnute policko by sa
    // uz nedalo vziat spat.
    const [zmeny, setZmeny] = useState({});   // { [id]: { is_active, show_dashboard } }
    const [ukladam, setUkladam] = useState(null);

    const hodnota = (a, pole) => zmeny[a.id]?.[pole] ?? a[pole];
    const zmenene = (a) => {
        const z = zmeny[a.id];
        return !!z && (z.is_active !== a.is_active || z.show_dashboard !== a.show_dashboard);
    };

    const prepni = (a, pole, val) => setZmeny(prev => ({
        ...prev,
        [a.id]: {
            is_active: a.is_active, show_dashboard: a.show_dashboard,
            ...prev[a.id], [pole]: val,
        },
    }));

    const ulozOznam = async (a) => {
        const z = zmeny[a.id];
        if (!z) return;
        setUkladam(a.id); setErr(''); setOk('');
        try {
            await updateAnnouncementFlags(a.id, z);
            setList(prev => prev.map(x => x.id === a.id ? { ...x, ...z } : x));
            setZmeny(prev => { const { [a.id]: _, ...zvysok } = prev; return zvysok; });
            setOk('Oznam bol uložený.');
        } catch (e) { setErr(e.message); }
        finally { setUkladam(null); }
    };

    // Oprava textu existujúceho oznamu — napr. preklep po zverejnení.
    const [upravujem, setUpravujem] = useState(null);   // id oznamu
    const [novyText,  setNovyText]  = useState('');
    const [ukladamText, setUkladamText] = useState(false);

    const zacniUpravu = (a) => { setUpravujem(a.id); setNovyText(a.body); setErr(''); setOk(''); };
    const zrusUpravu  = () => { setUpravujem(null); setNovyText(''); };
    const ulozText = async (a) => {
        const t = novyText.trim();
        if (!t) { setErr('Oznam nesmie byť prázdny'); return; }
        setUkladamText(true); setErr(''); setOk('');
        try {
            await updateAnnouncementText(a.id, t);
            setList(prev => prev.map(x => x.id === a.id ? { ...x, body: t } : x));
            zrusUpravu();
            setOk('Text oznamu bol opravený.');
        } catch (e) { setErr(e.message); }
        finally { setUkladamText(false); }
    };

    const naPrehlade = list.filter(a => a.is_active && a.show_dashboard).length;

    return (
        <div style={{ maxWidth: 700 }}>
            <div className={styles.header}>
                <h2>Oznamy</h2>
            </div>

            {/* Prehlad toho, co je kde vidiet. Samotne prepinanie je nizsie
                pri kazdom ozname — tlacidlo "Vypnut" tu uz netreba. */}
            {naPrehlade > 0 && (
                <div style={{
                    marginTop: 20, background: '#fffbea',
                    border: '1px solid #f0d060', borderLeft: '3px solid #e6b800',
                    borderRadius: 10, padding: '10px 16px',
                    fontSize: '0.85rem', color: '#7a5c00',
                }}>
                    Na Prehľade sa zobrazuje <strong>{naPrehlade}</strong>
                    {naPrehlade === 1 ? ' oznam' : naPrehlade < 5 ? ' oznamy' : ' oznamov'}.
                    Zaškrtávacími políčkami nižšie určíš, čo sa zobrazí na Prehľade
                    a čo v histórii.
                </div>
            )}

            {/* Formular na novy oznam. Pri prepracovani prepinacov (v2.60) sa
                nechtiac stratil, hoci funkcia submit() zostala — oznam sa tak
                nedal pridat vobec. */}
            <div style={{ marginTop: 20, background: '#fff', border: '1px solid #e9ecef',
                          borderRadius: 10, padding: 20 }}>
                <h4 style={{ margin: '0 0 10px', color: '#1a3a6b' }}>Nový oznam</h4>
                <textarea
                    value={text}
                    onChange={e => setText(e.target.value)}
                    rows={4}
                    placeholder="Napíš oznam pre hráčov…"
                    style={{
                        width: '100%', boxSizing: 'border-box',
                        padding: '10px', border: '1px solid #ddd',
                        borderRadius: 8, fontSize: '0.92rem',
                        resize: 'vertical', fontFamily: 'inherit',
                    }}
                />
                <div style={{ marginTop: 10, display: 'flex', gap: 10, alignItems: 'center',
                              flexWrap: 'wrap' }}>
                    <button className={styles.btn} onClick={submit} disabled={saving || !text.trim()}>
                        {saving ? 'Ukladám…' : 'Pridať oznam'}
                    </button>
                    {err && <span className={styles.error} style={{ marginTop: 0 }}>{err}</span>}
                    {ok  && <span className={styles.success} style={{ marginTop: 0 }}>{ok}</span>}
                </div>
            </div>

            <div style={{ marginTop: 24 }}>
                <h4 style={{ margin: '0 0 12px', color: '#1a3a6b' }}>História oznamov</h4>
                {loading && <p style={{ color: '#aaa' }}>Načítavam…</p>}
                {!loading && list.length === 0 && <p style={{ color: '#aaa' }}>Žiadne oznamy</p>}
                {list.map(a => (
                    <div key={a.id} style={{
                        background: a.is_active ? '#f0f5ff' : '#fafafa',
                        border: `1px solid ${a.is_active ? '#b6d0f5' : '#e9ecef'}`,
                        borderRadius: 8, padding: '10px 14px', marginBottom: 8,
                        opacity: a.is_active ? 1 : 0.6,
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <span style={{
                                fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase',
                                letterSpacing: '0.05em', color: a.is_active ? '#1a3a6b' : '#aaa',
                            }}>
                                {a.is_active ? '● Aktívny' : '○ Vypnutý'}
                            </span>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 5,
                                                fontSize: '0.75rem', color: '#555', cursor: 'pointer' }}>
                                    <input type="checkbox" checked={!!hodnota(a, 'show_dashboard')}
                                           onChange={e => prepni(a, 'show_dashboard', e.target.checked)} />
                                    Zobrazené v prehľade
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 5,
                                                fontSize: '0.75rem', color: '#555', cursor: 'pointer' }}>
                                    <input type="checkbox" checked={!!hodnota(a, 'is_active')}
                                           onChange={e => prepni(a, 'is_active', e.target.checked)} />
                                    Zobrazené v histórii
                                </label>
                                <button className={styles.btnSmall} disabled={!zmenene(a) || ukladam === a.id}
                                        onClick={() => ulozOznam(a)}
                                        style={{ opacity: zmenene(a) ? 1 : 0.4 }}>
                                    {ukladam === a.id ? '…' : 'Uložiť'}
                                </button>
                                <span style={{ fontSize: '0.75rem', color: '#aaa' }}>
                                    {a.created_by_username && `${a.created_by_username} · `}{fmtDate(a.created_at)}
                                </span>
                            </span>
                        </div>
                        {upravujem === a.id ? (
                            <div>
                                <textarea
                                    value={novyText}
                                    onChange={e => setNovyText(e.target.value)}
                                    rows={Math.min(12, Math.max(3, novyText.split(/\r?\n/).length + 1))}
                                    autoFocus
                                    aria-label="Text oznamu"
                                    style={{
                                        width: '100%', boxSizing: 'border-box',
                                        padding: '8px 10px', border: '1px solid #b6d0f5',
                                        borderRadius: 8, fontSize: '0.88rem', lineHeight: 1.5,
                                        resize: 'vertical', fontFamily: 'inherit',
                                    }}
                                />
                                <div style={{ marginTop: 6, display: 'flex', gap: 8 }}>
                                    <button className={styles.btnSmall} onClick={() => ulozText(a)}
                                            disabled={ukladamText || !novyText.trim() || novyText.trim() === a.body}>
                                        {ukladamText ? 'Ukladám…' : 'Uložiť text'}
                                    </button>
                                    <button className={styles.btnSmall} onClick={zrusUpravu} disabled={ukladamText}
                                            style={{ background: '#e9ecef', color: '#333' }}>
                                        Zrušiť
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                                <div style={{ flex: 1, fontSize: '0.88rem', color: '#333', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                                    {a.body}
                                </div>
                                <button className={styles.btnSmall} onClick={() => zacniUpravu(a)}
                                        disabled={upravujem !== null} title="Opraviť text oznamu">
                                    Upraviť
                                </button>
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}
