-- ============================================================
-- Migration 088: IIHF World Championship U20 2027 (MS juniorov)
--
-- Nova hokejova sutaz. Pouziva ten isty kod ako IIHF 2026 — endpointy si
-- schemu vyberaju podla sutaze (api/helpers/hokej.php). Schema wjc2027 ma
-- preto rovnake tabulky ako iihf2026.
--
-- Turnaj: 26. 12. 2026 – 5. 1. 2027, Edmonton (Rogers Place) a Red Deer
-- (Marchant Crane Centrium). 10 timov v dvoch skupinach po 5.
--   Skupina A (Red Deer):  SWE, FIN, USA, SVK, GER
--   Skupina B (Edmonton):  CZE, CAN, SUI, LAT, NOR
--
-- Zdroje:
--   zapasy skupin, casy (UTC) a odkazy — Flashscore, sutaz WCH U20
--     https://www.flashscore.com/hockey/world/wch-u20/
--   play-off (casy, miesta), formaty — Wikipedia 2027 World Junior
--     Championships; casy su tam v UTC-6, rovnako ako pri skupinach, kde
--     sa s Flashscore zhoduju na minutu.
--
-- Play-off:
--   21      o zostup 5A – 5B
--   22–25   stvrtfinale 1A–4B, 2A–3B, 1B–4A, 2B–3A (ktora dvojica pojde
--           v ktorom case, zatial nie je zverejnene — timy doplni admin)
--   26–27   semifinale (vitazi QF sa nasadzuju podla umiestnenia)
--   28, 29  o bronz, finale
--
-- Nazvy timov su slovenske, z ciselnika admin.countries (podla IIHF kodu).
-- Bodovanie ako IIHF 2026: skupiny a zapas o zostup 3+1+1, play-off 5+1+1.
-- ============================================================

BEGIN;

-- ── 1. Sutaz ────────────────────────────────────────────────────────────────
INSERT INTO admin.competitions (slug, name, sport, season, is_active, starts_at, ends_at)
SELECT 'wjc2027', 'IIHF World Championship U20 2027', 'hockey', '2026/27', TRUE,
       DATE '2026-12-26', DATE '2027-01-05'
 WHERE NOT EXISTS (SELECT 1 FROM admin.competitions WHERE slug = 'wjc2027');

-- ── 2. Schema a tabulky (struktura ako iihf2026) ────────────────────────────
CREATE SCHEMA IF NOT EXISTS wjc2027;

CREATE TABLE IF NOT EXISTS wjc2027.teams (
    code         VARCHAR(10) PRIMARY KEY,
    name         VARCHAR(100) NOT NULL,
    group_letter CHAR(1)      NOT NULL,
    api_name     VARCHAR(100),
    -- Odkaz do spolocneho ciselnika statov — z neho je slovensky nazov.
    country_code VARCHAR(6) REFERENCES admin.countries(country_code)
);

CREATE TABLE IF NOT EXISTS wjc2027.games (
    id                   SERIAL PRIMARY KEY,
    game_number          INTEGER NOT NULL UNIQUE,
    phase                VARCHAR(10) NOT NULL,
    team1                VARCHAR(10) REFERENCES wjc2027.teams(code),
    team2                VARCHAR(10) REFERENCES wjc2027.teams(code),
    starts_at            TIMESTAMPTZ NOT NULL,
    venue                VARCHAR(255) NOT NULL,
    score1               SMALLINT,
    score2               SMALLINT,
    status               VARCHAR(20) NOT NULL DEFAULT 'scheduled'
                         CHECK (status IN ('scheduled', 'live', 'finished')),
    final1               INTEGER,
    final2               INTEGER,
    updated_at           TIMESTAMP NOT NULL DEFAULT NOW(),
    flashscore_url       VARCHAR(500),
    ls_score1            INTEGER,
    ls_score2            INTEGER,
    ls_final1            INTEGER,
    ls_final2            INTEGER,
    ls_status            VARCHAR(20),
    ls_api_game_id       INTEGER,
    ls_updated_at        TIMESTAMP,
    ls_requests_expected INTEGER,
    ls_requests_actual   INTEGER NOT NULL DEFAULT 0,
    phase_id             INTEGER REFERENCES admin.competition_phases(id)
);
CREATE INDEX IF NOT EXISTS wjc_games_phase_id_idx ON wjc2027.games (phase_id);

CREATE TABLE IF NOT EXISTS wjc2027.tips (
    id         SERIAL PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES admin.users(id) ON DELETE CASCADE,
    game_id    INTEGER NOT NULL REFERENCES wjc2027.games(id),
    tip1       SMALLINT NOT NULL CHECK (tip1 >= 0),
    tip2       SMALLINT NOT NULL CHECK (tip2 >= 0),
    points     SMALLINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, game_id)
);

CREATE TABLE IF NOT EXISTS wjc2027.scoring_config (
    phase      VARCHAR(10) PRIMARY KEY,
    pts_winner SMALLINT NOT NULL DEFAULT 1,
    pts_goals1 SMALLINT NOT NULL DEFAULT 1,
    pts_goals2 SMALLINT NOT NULL DEFAULT 1,
    pts_exact  SMALLINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS wjc2027.group_standings (
    phase      VARCHAR(10) NOT NULL,
    team       VARCHAR(10) NOT NULL,
    rank       INTEGER NOT NULL DEFAULT 0,
    gp         INTEGER NOT NULL DEFAULT 0,
    w          INTEGER NOT NULL DEFAULT 0,
    d          INTEGER NOT NULL DEFAULT 0,
    l          INTEGER NOT NULL DEFAULT 0,
    gf         INTEGER NOT NULL DEFAULT 0,
    ga         INTEGER NOT NULL DEFAULT 0,
    pts        INTEGER NOT NULL DEFAULT 0,
    otw        INTEGER NOT NULL DEFAULT 0,
    otl        INTEGER NOT NULL DEFAULT 0,
    finalized  BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    PRIMARY KEY (phase, team)
);

CREATE TABLE IF NOT EXISTS wjc2027.livescore_daily (
    date         DATE PRIMARY KEY,
    api_calls    INTEGER NOT NULL DEFAULT 0,
    next_poll_at TIMESTAMP
);

-- Referencny rozpis — z neho Nastroje obnovia zapasy po testovacich datach.
CREATE TABLE IF NOT EXISTS wjc2027.games_pdf (
    game_number    INTEGER PRIMARY KEY,
    phase          VARCHAR(10) NOT NULL,
    team1          VARCHAR(10),
    team2          VARCHAR(10),
    starts_at      TIMESTAMPTZ NOT NULL,
    venue          VARCHAR(255),
    flashscore_url VARCHAR(500)
);

-- ── 3. Timy — slovenske nazvy z ciselnika statov ────────────────────────────
INSERT INTO wjc2027.teams (code, name, group_letter, api_name, country_code)
SELECT t.code, c.name_sk, t.grp, t.api, c.country_code
  FROM (VALUES ('SWE', 'A', 'Sweden U20'),       ('FIN', 'A', 'Finland U20'),
               ('USA', 'A', 'USA U20'),          ('SVK', 'A', 'Slovakia U20'),
               ('GER', 'A', 'Germany U20'),      ('CZE', 'B', 'Czech Republic U20'),
               ('CAN', 'B', 'Canada U20'),       ('SUI', 'B', 'Switzerland U20'),
               ('LAT', 'B', 'Latvia U20'),       ('NOR', 'B', 'Norway U20'))
       AS t(code, grp, api)
  JOIN admin.countries c ON c.sport_code_iihf = t.code
ON CONFLICT (code) DO UPDATE
   SET name = EXCLUDED.name, group_letter = EXCLUDED.group_letter,
       api_name = EXCLUDED.api_name, country_code = EXCLUDED.country_code;

DO $$
BEGIN
    IF (SELECT COUNT(*) FROM wjc2027.teams) <> 10 THEN
        RAISE EXCEPTION 'Ciselnik statov nepokryl vsetkych 10 timov (sport_code_iihf)';
    END IF;
END $$;

-- ── 4. Bodovanie ────────────────────────────────────────────────────────────
INSERT INTO wjc2027.scoring_config (phase, pts_winner, pts_goals1, pts_goals2, pts_exact) VALUES
    ('A', 3, 1, 1, 0), ('B', 3, 1, 1, 0), ('REL', 3, 1, 1, 0),
    ('QF', 5, 1, 1, 0), ('SF', 5, 1, 1, 0), ('BRONZE', 5, 1, 1, 0), ('GOLD', 5, 1, 1, 0)
ON CONFLICT (phase) DO NOTHING;

-- ── 5. Ciselnik faz ─────────────────────────────────────────────────────────
-- Zapas o zostup ma farbu GROUP: nepatri do pavuka a boduje sa ako skupina.
INSERT INTO admin.competition_phases
       (competition_id, phase_code, phase_name, match_stat_code, match_stat_desc,
        color_code, group_code, sort_order, is_active)
SELECT k.id, f.code, f.name, f.code, f.descr, f.color, f.grp, f.sort, TRUE
  FROM admin.competitions k,
       (VALUES ('A',   'Skupina A',   'Skupina A',     'GROUP',   'A',   10),
               ('B',   'Skupina B',   'Skupina B',     'GROUP',   'B',   20),
               ('REL', 'O zostup',    'Zápas o zostup','GROUP',   'REL', 25),
               ('QF',  'Štvrťfinále', 'Štvrťfinále',   'PLAYOFF', 'QF',  30),
               ('SF',  'Semifinále',  'Semifinále',    'PLAYOFF', 'SF',  40),
               ('BR',  'O 3. miesto', 'Zápas o bronz', 'BRONZE',  'BR',  50),
               ('F',   'Finále',      'Finále',        'GOLD',    'F',   60))
       AS f(code, name, descr, color, grp, sort)
 WHERE k.slug = 'wjc2027'
   AND NOT EXISTS (SELECT 1 FROM admin.competition_phases p
                    WHERE p.competition_id = k.id AND p.phase_code = f.code);

-- ── 6. Zapasy ───────────────────────────────────────────────────────────────
INSERT INTO wjc2027.games_pdf (game_number, phase, team1, team2, starts_at, venue, flashscore_url) VALUES
    (1, 'B', 'CZE', 'NOR', '2026-12-26 18:00:00+00', 'Rogers Place, Edmonton', 'https://www.flashscore.com/match/hockey/czech-republic-n5YYqbwk/norway-nyqUhnsJ/?mid=0W7fUmZA'),
    (2, 'A', 'SWE', 'FIN', '2026-12-26 20:30:00+00', 'Marchant Crane Centrium, Red Deer', 'https://www.flashscore.com/match/hockey/sweden-MFCb1chr/finland-EaxxArR9/?mid=8ISAHkY7'),
    (3, 'B', 'CAN', 'SUI', '2026-12-26 23:00:00+00', 'Rogers Place, Edmonton', 'https://www.flashscore.com/match/hockey/canada-boZEayNf/switzerland-tQ4ibbBg/?mid=8dB2SR3N'),
    (4, 'A', 'USA', 'GER', '2026-12-27 01:30:00+00', 'Marchant Crane Centrium, Red Deer', 'https://www.flashscore.com/match/hockey/usa-ClwJbex1/germany-CGV6rdN7/?mid=jJPEHAk5'),
    (5, 'B', 'LAT', 'CZE', '2026-12-27 18:00:00+00', 'Rogers Place, Edmonton', 'https://www.flashscore.com/match/hockey/latvia-UDy26aFE/czech-republic-n5YYqbwk/?mid=SI9nW94b'),
    (6, 'A', 'SVK', 'SWE', '2026-12-27 20:30:00+00', 'Marchant Crane Centrium, Red Deer', 'https://www.flashscore.com/match/hockey/slovakia-b7qrWd9L/sweden-MFCb1chr/?mid=6BsUMpAm'),
    (7, 'B', 'SUI', 'NOR', '2026-12-27 23:00:00+00', 'Rogers Place, Edmonton', 'https://www.flashscore.com/match/hockey/switzerland-tQ4ibbBg/norway-nyqUhnsJ/?mid=QFjzsRIG'),
    (8, 'A', 'GER', 'FIN', '2026-12-28 01:30:00+00', 'Marchant Crane Centrium, Red Deer', 'https://www.flashscore.com/match/hockey/germany-CGV6rdN7/finland-EaxxArR9/?mid=pvEaLhjt'),
    (9, 'A', 'SVK', 'USA', '2026-12-28 20:30:00+00', 'Marchant Crane Centrium, Red Deer', 'https://www.flashscore.com/match/hockey/slovakia-b7qrWd9L/usa-ClwJbex1/?mid=IiC7JWKh'),
    (10, 'B', 'CAN', 'LAT', '2026-12-28 23:00:00+00', 'Rogers Place, Edmonton', 'https://www.flashscore.com/match/hockey/canada-boZEayNf/latvia-UDy26aFE/?mid=vu2YM5Rp'),
    (11, 'B', 'SUI', 'CZE', '2026-12-29 18:00:00+00', 'Rogers Place, Edmonton', 'https://www.flashscore.com/match/hockey/switzerland-tQ4ibbBg/czech-republic-n5YYqbwk/?mid=ML6vYVZo'),
    (12, 'A', 'FIN', 'USA', '2026-12-29 20:30:00+00', 'Marchant Crane Centrium, Red Deer', 'https://www.flashscore.com/match/hockey/finland-EaxxArR9/usa-ClwJbex1/?mid=pMrpJ29C'),
    (13, 'B', 'NOR', 'CAN', '2026-12-29 23:00:00+00', 'Rogers Place, Edmonton', 'https://www.flashscore.com/match/hockey/norway-nyqUhnsJ/canada-boZEayNf/?mid=WYlKp9Ji'),
    (14, 'A', 'SWE', 'GER', '2026-12-30 01:30:00+00', 'Marchant Crane Centrium, Red Deer', 'https://www.flashscore.com/match/hockey/sweden-MFCb1chr/germany-CGV6rdN7/?mid=C8pxLOv0'),
    (15, 'B', 'NOR', 'LAT', '2026-12-30 19:00:00+00', 'Rogers Place, Edmonton', 'https://www.flashscore.com/match/hockey/norway-nyqUhnsJ/latvia-UDy26aFE/?mid=bTlru5mT'),
    (16, 'A', 'GER', 'SVK', '2026-12-30 22:30:00+00', 'Marchant Crane Centrium, Red Deer', 'https://www.flashscore.com/match/hockey/germany-CGV6rdN7/slovakia-b7qrWd9L/?mid=bqTMFlKH'),
    (17, 'B', 'LAT', 'SUI', '2026-12-31 18:00:00+00', 'Rogers Place, Edmonton', 'https://www.flashscore.com/match/hockey/latvia-UDy26aFE/switzerland-tQ4ibbBg/?mid=IkmSrml4'),
    (18, 'A', 'FIN', 'SVK', '2026-12-31 20:30:00+00', 'Marchant Crane Centrium, Red Deer', 'https://www.flashscore.com/match/hockey/finland-EaxxArR9/slovakia-b7qrWd9L/?mid=hnnhHtvP'),
    (19, 'B', 'CZE', 'CAN', '2026-12-31 23:00:00+00', 'Rogers Place, Edmonton', 'https://www.flashscore.com/match/hockey/czech-republic-n5YYqbwk/canada-boZEayNf/?mid=WdRUDSlU'),
    (20, 'A', 'USA', 'SWE', '2027-01-01 01:30:00+00', 'Marchant Crane Centrium, Red Deer', 'https://www.flashscore.com/match/hockey/usa-ClwJbex1/sweden-MFCb1chr/?mid=0CFdugQE'),
    (21, 'REL',    NULL, NULL, '2027-01-02 16:00:00+00', 'Rogers Place, Edmonton', NULL),
    (22, 'QF',     NULL, NULL, '2027-01-02 18:00:00+00', 'Marchant Crane Centrium, Red Deer', NULL),
    (23, 'QF',     NULL, NULL, '2027-01-02 20:30:00+00', 'Rogers Place, Edmonton', NULL),
    (24, 'QF',     NULL, NULL, '2027-01-02 23:00:00+00', 'Marchant Crane Centrium, Red Deer', NULL),
    (25, 'QF',     NULL, NULL, '2027-01-03 01:30:00+00', 'Rogers Place, Edmonton', NULL),
    (26, 'SF',     NULL, NULL, '2027-01-04 21:30:00+00', 'Rogers Place, Edmonton', NULL),
    (27, 'SF',     NULL, NULL, '2027-01-05 01:30:00+00', 'Rogers Place, Edmonton', NULL),
    (28, 'BRONZE', NULL, NULL, '2027-01-05 21:30:00+00', 'Rogers Place, Edmonton', NULL),
    (29, 'GOLD',   NULL, NULL, '2027-01-06 01:30:00+00', 'Rogers Place, Edmonton', NULL)
ON CONFLICT (game_number) DO NOTHING;

INSERT INTO wjc2027.games (game_number, phase, team1, team2, starts_at, venue, flashscore_url)
SELECT game_number, phase, team1, team2, starts_at, venue, flashscore_url
  FROM wjc2027.games_pdf
ON CONFLICT (game_number) DO NOTHING;

-- Faza z ciselnika (BRONZE/GOLD maju v ciselniku kody BR/F — ako IIHF 2026).
UPDATE wjc2027.games g
   SET phase_id = p.id
  FROM admin.competition_phases p, admin.competitions k
 WHERE k.slug = 'wjc2027' AND p.competition_id = k.id
   AND p.phase_code = CASE g.phase WHEN 'BRONZE' THEN 'BR' WHEN 'GOLD' THEN 'F' ELSE g.phase END;

DO $$
BEGIN
    IF (SELECT COUNT(*) FROM wjc2027.games) <> 29 THEN
        RAISE EXCEPTION 'Cakalo sa 29 zapasov';
    END IF;
    IF EXISTS (SELECT 1 FROM wjc2027.games WHERE phase_id IS NULL) THEN
        RAISE EXCEPTION 'Niektory zapas nema fazu z ciselnika';
    END IF;
END $$;

INSERT INTO admin.schema_versions (version, description)
VALUES (88, 'MS U20 2027 (wjc2027): sutaz, schema, timy, fazy a 29 zapasov')
ON CONFLICT (version) DO NOTHING;

COMMIT;
