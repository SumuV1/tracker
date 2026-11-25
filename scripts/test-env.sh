#!/usr/bin/env bash
# Izolowane środowisko testowe: własna sieć, pusta baza z db/init, aplikacja
# zbudowana z bieżącego drzewa na 127.0.0.1:$TEST_PORT (domyślnie 3199).
# Nie dotyka produkcji (inne nazwy kontenerów, sieci, wolumenów i tagu obrazu).
#
#   scripts/test-env.sh up     — zbuduj, uruchom, załóż konta i dane
#   scripts/test-env.sh down   — usuń wszystko, co powstało
#
# Konta: test/testtest12 (z danymi jak po ~2 miesiącach używania)
# i test2/testtest12 (puste — do sprawdzania, że dane kont są rozdzielone).
set -euo pipefail
cd "$(dirname "$0")/.."

P=sledzik-test
PORT="${TEST_PORT:-3199}"
B="http://127.0.0.1:$PORT/api"

down() {
  podman rm -f "$P-app" "$P-db" >/dev/null 2>&1 || true
  podman network rm "$P" >/dev/null 2>&1 || true
  podman rmi "tracker-app:test" >/dev/null 2>&1 || true
}

psql_() { podman exec -i "$P-db" psql -q -v ON_ERROR_STOP=1 -U tracker -d tracker "$@"; }

user() {   # login → wiersz w users z hasłem testtest12 (scrypt jak w server/auth.js)
  local hash
  hash=$(PASS=testtest12 node -e 'const c=require("crypto");const s=c.randomBytes(16);const h=c.scryptSync(process.env.PASS,s,32,{N:16384,r:8,p:1,maxmem:64*1024*1024});process.stdout.write(`scrypt$16384$8$1$${s.toString("base64")}$${h.toString("base64")}`)')
  psql_ -v login="$1" -v hash="$hash" <<<"INSERT INTO users (login, password_hash) VALUES (:'login', :'hash');"
}

up() {
  down
  echo "▶ obraz"; podman build -q -t tracker-app:test . >/dev/null
  podman network create "$P" >/dev/null
  echo "▶ baza"
  podman run -d --name "$P-db" --network "$P" --network-alias db \
    -e POSTGRES_USER=tracker -e POSTGRES_PASSWORD=test -e POSTGRES_DB=tracker \
    -v ./db/init:/docker-entrypoint-initdb.d:ro,Z docker.io/library/postgres:16-alpine >/dev/null
  # Obraz Postgresa restartuje się raz po wykonaniu db/init — czekamy na
  # komunikat gotowości PO tym restarcie, nie na pierwszy.
  for _ in $(seq 60); do
    [ "$(podman logs "$P-db" 2>&1 | grep -c 'ready to accept connections')" -ge 2 ] && break; sleep 1
  done
  user test; user test2
  # test — administrator (poprawia produkty wspólne), test2 — zwykłe konto.
  # Jeden produkt „z Open Food Facts” bez sieci, do testów katalogu.
  psql_ <<'SQL'
UPDATE users SET is_admin = true WHERE login = 'test';
INSERT INTO foods (source, off_barcode, name, category, kcal, protein_g, carbs_g, fat_g, fiber_g, salt_g, fetched_at)
VALUES ('off', '5900000000017', 'Jogurt naturalny OFF-test', '🥛 Nabiał', 61, 4.3, 4.7, 2.5, 0, 0.1, now())
ON CONFLICT DO NOTHING;
SQL
  echo "▶ aplikacja"
  podman run -d --name "$P-app" --network "$P" -e DATABASE_URL=postgres://tracker:test@db:5432/tracker \
    -p "127.0.0.1:$PORT:3000" tracker-app:test >/dev/null
  for _ in $(seq 30); do curl -sf "http://127.0.0.1:$PORT/" >/dev/null && break; sleep 1; done
  echo "▶ dane"; seed
  echo "✓ środowisko testowe: http://127.0.0.1:$PORT (test / testtest12)"
}

seed() {
  # Ciasteczko sesji jest Secure — curl nie odeśle go po http, więc bierzemy
  # je wprost z nagłówka odpowiedzi i podajemy ręcznie.
  local ck
  ck=$(curl -sf -D - -o /dev/null -H 'content-type: application/json' -d '{"login":"test","password":"testtest12"}' "$B/auth/login" \
    | tr -d '\r' | sed -n 's/^[Ss]et-[Cc]ookie: \([^;]*\).*/\1/p')
  [ -n "$ck" ] || { echo "  ! logowanie konta test nie przeszło" >&2; exit 1; }
  req() { curl -sf -X "$1" -H "cookie: $ck" -H 'content-type: application/json' ${3:+--data-binary "$3"} "$B/$2" >/dev/null || echo "  ! $1 $2 nie przeszło"; }
  req POST habits '{"name":"Pobudka i woda","category":"Zdrowie","reminderTime":"06:30","durationMin":30}'
  req POST habits '{"name":"Medytacja 10 minut","category":"Zdrowie","reminderTime":"06:45","durationMin":15}'
  req POST habits '{"name":"Trening siłowy na siłowni","category":"Zdrowie","reminderTime":"07:00","durationMin":90}'
  req POST habits '{"name":"Bez słodyczy","category":"Zdrowie"}'
  req POST habits '{"name":"Głęboka praca","category":"Praca","reminderTime":"09:00","durationMin":180}'
  req POST habits '{"name":"Spacer","category":"Czas dla siebie","reminderTime":"09:30","durationMin":45,"required":false}'
  req POST habits '{"name":"Nauka angielskiego z aplikacją i powtórka słówek z całego tygodnia","category":"Rozwój osobisty","reminderTime":"20:00","durationMin":30}'
  req POST habits '{"name":"Czytanie","category":"Rozwój osobisty","reminderTime":"21:00","durationMin":60,"required":false}'
  req POST habits '{"name":"Telefon do rodziców","category":"Relacje","required":false}'
  req POST habits '{"name":"Budżet","category":"Finanse osobiste"}'
  # Dwa wyliczenia: starsze sprzed dwóch miesięcy (inny limit) i aktualne
  # od tygodnia — kalendarz liczy procent każdego dnia od swojego limitu.
  req POST profile/calcs "{\"validFrom\":\"$(date -d '-60 days' +%F)\",\"weightKg\":87.7,\"heightCm\":181,\"ageYears\":34,\"sex\":\"M\",\"activity\":1,\"waistCm\":90.4,\"neckCm\":39}"
  req POST profile/calcs "{\"validFrom\":\"$(date -d '-7 days' +%F)\",\"weightKg\":84.5,\"heightCm\":181,\"ageYears\":34,\"sex\":\"M\",\"activity\":2,\"waistCm\":88,\"neckCm\":39,\"hipsCm\":98}"
  for w in 8 7 6 5 4 3 2 1 0; do
    req POST measurements "{\"day\":\"$(date -d "-$((w*7)) days" +%F)\",\"weightKg\":$(node -p "84.5+$w*0.4"),\"waistCm\":$(node -p "(88+$w*0.3).toFixed(1)"),\"neckCm\":39,\"hipsCm\":98}"
  done
  req POST goals '{"name":"Schudnąć do 80 kg do wakacji","category":"Zdrowie","deadline":"2027-06-30","note":"Deficyt 300–400 kcal, trening 5× w tygodniu"}'
  req POST goals '{"name":"Przeczytać 24 książki w roku","category":"Rozwój osobisty"}'
  req POST avoid '{"name":"Scrollowanie telefonu w łóżku","note":"Telefon ładuje się w kuchni"}'
  req POST anchors '{"emoji":"🌊","label":"Fala mija — oddychaj"}'
  req POST stability/principles/seed
  req POST plans "$(cat shared/plans/tyler-durden.json)"
  psql_ <<'SQL'
-- odhaczenia z 60 dni, ~70% skuteczności; dziś Finanse nieodhaczone (test e2e)
INSERT INTO habit_logs (habit_id, day)
SELECT h.id, current_date - g FROM habits h, generate_series(0, 60) g
 WHERE (hashtext(h.id::text || g::text) % 100 + 100) % 100 < CASE WHEN g = 0 THEN 40 ELSE 72 END
   AND NOT (g = 0 AND h.category = 'Finanse osobiste')
ON CONFLICT DO NOTHING;
INSERT INTO goal_habits SELECT g.id, h.id FROM goals g, habits h WHERE (g.id + h.id) % 3 = 0 ON CONFLICT DO NOTHING;
INSERT INTO mood_checkins (user_id, at, state, intensity, note)
SELECT 1, now() - (g || ' hours')::interval * 7, (ARRAY['spokoj','napiecie','zlosc','lek','dolek','nakrecenie'])[1 + (g % 6)], 1 + (g % 5),
       CASE WHEN g % 4 = 0 THEN 'Spotkanie w pracy, dużo maili' END
  FROM generate_series(1, 28) g;
INSERT INTO meal_entries (user_id, day, name, grams, kcal, protein_g, carbs_g, fat_g, fiber_g, salt_g, eaten_at)
SELECT 1, current_date - d, m.name, m.g, m.kcal, m.p, m.c, m.f, 3, 0.5, m.t::time
  FROM generate_series(0, 13) d,
  (VALUES ('Owsianka z bananem i masłem orzechowym', 320, 520, 18, 70, 16, '07:30'),
          ('Kawa z mlekiem', 250, 60, 3, 5, 3, '07:40'),
          ('Kanapka z szynką', 150, 330, 20, 35, 11, '10:45'),
          ('Kurczak z ryżem i brokułami', 450, 680, 52, 78, 14, '13:50'),
          ('Łosoś pieczony z ziemniakami', 400, 610, 38, 45, 28, '19:00')) m(name, g, kcal, p, c, f, t)
 WHERE d > 0 OR m.t < '11:00';
INSERT INTO plan_exercise_logs (user_id, plan_id, log_date, day_key, kind, ex_index, ex_name, max_load)
SELECT 1, p.id, current_date - w * 7, d.key, 'ex', e.ord - 1, e.ex->>'name', 40 + e.ord * 10 + (6 - w) * 2.5
  FROM training_plans p, jsonb_each(p.data->'days') d, jsonb_array_elements(d.value->'exercises') WITH ORDINALITY e(ex, ord), generate_series(1, 6) w
ON CONFLICT DO NOTHING;
SQL
}

case "${1:-}" in
  up) up ;;
  down) down; echo "✓ środowisko testowe usunięte" ;;
  *) echo "użycie: $0 up|down" >&2; exit 2 ;;
esac
