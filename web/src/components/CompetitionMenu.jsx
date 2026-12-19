import { useState, useEffect, useRef } from 'react';
import { useCompetition } from '../context/CompetitionContext';
import styles from './CompetitionMenu.module.css';

// Logo turnaja: /logos/tournament_logo_<slug>.png
export const tournamentLogo = slug => `/logos/tournament_logo_${slug}.png`;

// Prepínač súťaží v bočnom menu — s logami turnajov.
//
// Predtým to bol natívny <select>, ktorý obrázky zobraziť nevie, takže v menu
// boli iba názvy. Zoznam sa rozbaľuje priamo v lište (nie ako plávajúce okno),
// aby ho posúvateľná lišta neorezala.
//
// `showLogo` — logo aktívnej súťaže aj na tlačidle (admin; používateľská lišta
// ho má nad tlačidlom vo veľkom).
export default function CompetitionMenu({ showLogo = false, label = null }) {
    const { competitions, activeCompetition, switchCompetition } = useCompetition();
    const [open, setOpen]         = useState(false);
    const [prepinam, setPrepinam] = useState(false);
    const ref = useRef(null);

    // Zavrie sa klikom mimo alebo klávesom Escape.
    useEffect(() => {
        if (!open) return;
        const mimo = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        const esc  = e => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', mimo);
        document.addEventListener('keydown', esc);
        return () => {
            document.removeEventListener('mousedown', mimo);
            document.removeEventListener('keydown', esc);
        };
    }, [open]);

    if (!competitions.length) return null;

    const vyber = async id => {
        setOpen(false);
        if (id === activeCompetition?.id) return;
        setPrepinam(true);
        try { await switchCompetition(id); }
        finally { setPrepinam(false); }
    };

    const skryLogo = e => { e.currentTarget.style.visibility = 'hidden'; };

    return (
        <div className={styles.wrap} ref={ref}>
            {label && <span className={styles.label}>{label}</span>}
            <button
                type="button"
                className={styles.trigger}
                onClick={() => setOpen(o => !o)}
                disabled={prepinam}
                aria-expanded={open}
                aria-haspopup="listbox"
            >
                {showLogo && activeCompetition && (
                    <img src={tournamentLogo(activeCompetition.slug)} alt=""
                         className={styles.triggerLogo} onError={skryLogo} />
                )}
                <span className={styles.triggerText}>
                    <span className={styles.name}>{activeCompetition?.name ?? 'Vyber súťaž'}</span>
                    <span className={styles.hint}>
                        {prepinam ? 'prepínam…' : open ? 'zavrieť ▴' : 'zmeniť súťaž ▾'}
                    </span>
                </span>
            </button>

            {open && (
                <ul className={styles.list} role="listbox" aria-label="Súťaže">
                    {competitions.map(c => {
                        const aktivna = c.id === activeCompetition?.id;
                        return (
                            <li key={c.id} role="option" aria-selected={aktivna}>
                                <button
                                    type="button"
                                    className={`${styles.item} ${aktivna ? styles.itemActive : ''}`}
                                    onClick={() => vyber(c.id)}
                                >
                                    <span className={styles.logoBox}>
                                        <img src={tournamentLogo(c.slug)} alt="" className={styles.logo}
                                             onError={skryLogo} />
                                    </span>
                                    <span className={styles.itemName}>{c.name}</span>
                                    {aktivna && <span className={styles.check} aria-hidden="true">✓</span>}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
