-- ============================================================
-- Migration 089: hlavna skupina MS U20 2027 — "Žijeme hokejom U20 2027"
--
-- Rovnaka ako hlavne skupiny ostatnych sutazi ("Žijeme hokejom 2026",
-- "Žijeme futbalom 2026"): verejna, zalozil ju Milo a je v nej prijaty clen.
-- Milo sa hlada podla mena — v DEV a v produkcii moze mat ine id.
--
-- Opakovane spustenie nic nezdvoji.
-- ============================================================

BEGIN;

INSERT INTO admin.friend_groups (name, description, created_by, competition_id, visibility, created_at)
SELECT 'Žijeme hokejom U20 2027', NULL, u.id, k.id, 'public', NOW()
  FROM admin.competitions k, admin.users u
 WHERE k.slug = 'wjc2027' AND u.username = 'Milo'
   AND NOT EXISTS (SELECT 1 FROM admin.friend_groups fg
                    WHERE fg.competition_id = k.id AND fg.name = 'Žijeme hokejom U20 2027');

INSERT INTO admin.group_members (group_id, user_id, status, joined_at)
SELECT fg.id, fg.created_by, 'accepted', NOW()
  FROM admin.friend_groups fg
  JOIN admin.competitions k ON k.id = fg.competition_id
 WHERE k.slug = 'wjc2027' AND fg.name = 'Žijeme hokejom U20 2027'
   AND NOT EXISTS (SELECT 1 FROM admin.group_members gm
                    WHERE gm.group_id = fg.id AND gm.user_id = fg.created_by);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM admin.friend_groups fg
                     JOIN admin.competitions k ON k.id = fg.competition_id
                    WHERE k.slug = 'wjc2027' AND fg.name = 'Žijeme hokejom U20 2027') THEN
        RAISE EXCEPTION 'Skupina nevznikla — chyba sutaz wjc2027 (migracia 088) alebo pouzivatel Milo';
    END IF;
END $$;

INSERT INTO admin.schema_versions (version, description)
VALUES (89, 'Hlavna skupina MS U20 2027: Žijeme hokejom U20 2027')
ON CONFLICT (version) DO NOTHING;

COMMIT;
