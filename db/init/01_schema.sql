-- Schemat Trackera. Plik jest idempotentny: uruchamiany przez Postgresa przy
-- inicjalizacji pustego wolumenu, a na istniejącej bazie przez ./scripts/db-init.sh

-- ── Konta ─────────────────────────────────────────────────────────────────
-- Rejestracja jest zamknięta — konta zakłada ./scripts/create-user.sh
CREATE TABLE IF NOT EXISTS users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  login         text NOT NULL CHECK (length(btrim(login)) BETWEEN 2 AND 64),
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
-- unikalność bez względu na wielkość liter
CREATE UNIQUE INDEX IF NOT EXISTS users_login_key ON users (lower(login));
-- Ścieżka zakładki, na której aplikacja otwiera się z gołego "/" (skrót na
-- ekranie głównym). NULL = stabilizacja. Dozwolone wartości pilnuje API —
-- lista zakładek żyje w kodzie, nie w bazie.
ALTER TABLE users ADD COLUMN IF NOT EXISTS start_tab text;
-- Zakładki ukryte na tym koncie (klucze z TABS w frontend/src/lib/router.js).
-- Trzymamy ukryte, nie widoczne: zakładka dodana w przyszłości pokaże się
-- każdemu sama. Co najmniej jedna musi zostać — pilnuje API.
ALTER TABLE users ADD COLUMN IF NOT EXISTS hidden_tabs text[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS sessions (
  token      text PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx    ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at);

-- Nieudane próby logowania. Licznik musi przeżyć restart kontenera, inaczej
-- każde wdrożenie zeruje limit i zgadywanie hasła może lecieć od nowa.
CREATE TABLE IF NOT EXISTS login_attempts (
  id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ip     text NOT NULL,
  at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_ip_at_idx ON login_attempts (ip, at);

-- ── Nawyki ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS habits (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (length(btrim(name)) > 0),
  category      text NOT NULL,
  reminder_time time,                     -- NULL = bez przypomnienia
  position      int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS habits_user_idx ON habits (user_id);
-- Grafik: nawyk z godziną to blok na osi doby, od reminder_time przez
-- duration_min minut. Obowiązkowy rysuje się pełnym kolorem, opcjonalny
-- w paski. Starym nawykom domyślne wartości dają pół godziny i obowiązek.
ALTER TABLE habits ADD COLUMN IF NOT EXISTS duration_min smallint NOT NULL DEFAULT 30 CHECK (duration_min BETWEEN 5 AND 720);
ALTER TABLE habits ADD COLUMN IF NOT EXISTS required boolean NOT NULL DEFAULT true;

-- Obecność wiersza = nawyk odhaczony tego dnia. Klucz złożony zastępuje
-- klucze postaci "<idNawyku>_<data>" z modelu klucz–wartość i sprawia, że
-- odhaczenie jest pojedynczym zapisem zamiast nadpisania całego bloba.
CREATE TABLE IF NOT EXISTS habit_logs (
  habit_id bigint NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  day      date NOT NULL,
  done_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (habit_id, day)
);
CREATE INDEX IF NOT EXISTS habit_logs_day_idx ON habit_logs (day);

-- ── Cele ──────────────────────────────────────────────────────────────────
-- Cel ogólny w jednej z sześciu kategorii nawyków („Przebiec półmaraton",
-- „Poduszka finansowa"). Sam niczego nie odhacza — postęp bierze się
-- z nawyków, które pod niego podpięto. Osiągnięcie to data, nie flaga,
-- żeby lista osiągniętych mogła mówić „kiedy".
CREATE TABLE IF NOT EXISTS goals (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(btrim(name)) > 0),
  category    text NOT NULL,
  note        text,                       -- po czym poznasz, że osiągnięty
  deadline    date,                       -- NULL = bez terminu
  achieved_at timestamptz,                -- NULL = w toku
  position    int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS goals_user_idx ON goals (user_id);

-- Wiele do wielu: jeden nawyk może służyć kilku celom (bieganie → zdrowie
-- i czas dla siebie). Usunięcie celu albo nawyku zabiera samo powiązanie,
-- nigdy drugą stronę. Właściciela obu stron sprawdza API.
CREATE TABLE IF NOT EXISTS goal_habits (
  goal_id  bigint NOT NULL REFERENCES goals(id)  ON DELETE CASCADE,
  habit_id bigint NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  PRIMARY KEY (goal_id, habit_id)
);
CREATE INDEX IF NOT EXISTS goal_habits_habit_idx ON goal_habits (habit_id);

-- ── Profil ────────────────────────────────────────────────────────────────
-- Trzymamy wyłącznie dane wejściowe. BMI oraz przemiana materii są funkcjami
-- tych wartości i liczone są przy odczycie — dzięki temu nie mogą rozjechać
-- się z profilem po edycji, co przy zapisanych wynikach było możliwe.
CREATE TABLE IF NOT EXISTS profiles (
  user_id    bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  weight_kg  numeric(5,2) CHECK (weight_kg > 0),
  height_cm  numeric(5,2) CHECK (height_cm > 0),
  age_years  int          CHECK (age_years > 0 AND age_years < 130),
  sex        char(1)      CHECK (sex IN ('M','F')),
  activity   smallint NOT NULL DEFAULT 1 CHECK (activity BETWEEN 0 AND 4),
  -- Obwody do metody US Navy. Zakresy to granice walidacji modelu, nie
  -- fizjologii — poza nimi wzór przestaje cokolwiek znaczyć.
  neck_cm    numeric(5,2) CHECK (neck_cm  BETWEEN 20 AND 70),
  waist_cm   numeric(5,2) CHECK (waist_cm BETWEEN 40 AND 200),
  hips_cm    numeric(5,2) CHECK (hips_cm  BETWEEN 50 AND 200),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Dla baz założonych przed dodaniem obwodów. ADD COLUMN IF NOT EXISTS pomija
-- kolumnę razem z jej ograniczeniem, więc ponowne uruchomienie nic nie psuje.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS neck_cm  numeric(5,2) CHECK (neck_cm  BETWEEN 20 AND 70);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS waist_cm numeric(5,2) CHECK (waist_cm BETWEEN 40 AND 200);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS hips_cm  numeric(5,2) CHECK (hips_cm  BETWEEN 50 AND 200);

-- Historia pomiarów ciała. Profil trzyma stan bieżący, ta tabela przebieg
-- w czasie — bez niej tkanka tłuszczowa liczona metodą US Navy nie ma jak
-- pokazać trendu, a przy błędzie ±3–4 p.p. tylko trend cokolwiek znaczy.
-- Jeden wiersz na dzień: kilka ważeń tego samego dnia to szum, nie dane.
CREATE TABLE IF NOT EXISTS body_measurements (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        date NOT NULL,
  weight_kg  numeric(5,2) CHECK (weight_kg > 0),
  neck_cm    numeric(5,2) CHECK (neck_cm  BETWEEN 20 AND 70),
  waist_cm   numeric(5,2) CHECK (waist_cm BETWEEN 40 AND 200),
  hips_cm    numeric(5,2) CHECK (hips_cm  BETWEEN 50 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, day)
);
CREATE INDEX IF NOT EXISTS body_measurements_user_day_idx ON body_measurements (user_id, day);

-- ── Produkty ──────────────────────────────────────────────────────────────
-- source: 'builtin' — baza wbudowana, wspólna dla wszystkich
--         'custom'  — produkt użytkownika, prywatny
--         'off'     — pobrany z OpenFoodFacts; tabela służy zarazem za cache,
--                     żeby nie odpytywać API o ten sam kod kreskowy dwa razy
-- Wszystkie wartości odżywcze są na 100 g.
CREATE TABLE IF NOT EXISTS foods (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source      text NOT NULL CHECK (source IN ('builtin','custom','off','recipe')),
  user_id     bigint REFERENCES users(id) ON DELETE CASCADE,  -- NULL = wspólny
  off_barcode text,
  name        text NOT NULL CHECK (length(btrim(name)) > 0),
  category    text,
  kcal        numeric(7,2) NOT NULL CHECK (kcal >= 0),
  protein_g   numeric(6,2) NOT NULL DEFAULT 0,
  carbs_g     numeric(6,2) NOT NULL DEFAULT 0,
  fat_g       numeric(6,2) NOT NULL DEFAULT 0,
  fiber_g     numeric(6,2) NOT NULL DEFAULT 0,
  salt_g      numeric(6,2) NOT NULL DEFAULT 0,
  fetched_at  timestamptz,                                    -- kiedy z OFF
  created_at  timestamptz NOT NULL DEFAULT now(),
  -- produkt prywatny wtedy i tylko wtedy, gdy ma właściciela
  CONSTRAINT foods_owner_matches_source CHECK ((source IN ('custom','recipe')) = (user_id IS NOT NULL)),
  CONSTRAINT foods_barcode_only_for_off CHECK (off_barcode IS NULL OR source = 'off')
);
CREATE UNIQUE INDEX IF NOT EXISTS foods_off_barcode_key ON foods (off_barcode) WHERE source = 'off';
CREATE INDEX IF NOT EXISTS foods_user_idx ON foods (user_id);
CREATE INDEX IF NOT EXISTS foods_name_idx ON foods (lower(name));

-- „Danie" to pozycja, którą je się jako posiłek, a nie składnik: zupa, pizza,
-- sałatka, pierogi. Flaga jest na wspólnych wierszach katalogu, bo aplikacja
-- jest jednoosobowa — przy wielu kontach trzeba by ją przenieść do osobnej
-- tabeli wiążącej użytkownika z produktem.
ALTER TABLE foods ADD COLUMN IF NOT EXISTS is_dish boolean NOT NULL DEFAULT false;
-- Waga po przygotowaniu. Gotowanie odparowuje wodę, więc suma składników nie
-- jest wagą gotowego dania — bez tego wartości na 100 g wychodziłyby za niskie.
-- NULL = licz z sumy składników.
ALTER TABLE foods ADD COLUMN IF NOT EXISTS recipe_yield_g numeric(7,2) CHECK (recipe_yield_g IS NULL OR recipe_yield_g > 0);
-- Źródło 'recipe' i właściciel dla przepisów doszły po pierwszym wydaniu tabeli.
ALTER TABLE foods DROP CONSTRAINT IF EXISTS foods_source_check;
ALTER TABLE foods ADD CONSTRAINT foods_source_check CHECK (source IN ('builtin','custom','off','recipe'));
ALTER TABLE foods DROP CONSTRAINT IF EXISTS foods_owner_matches_source;
ALTER TABLE foods ADD CONSTRAINT foods_owner_matches_source CHECK ((source IN ('custom','recipe')) = (user_id IS NOT NULL));
CREATE INDEX IF NOT EXISTS foods_dish_idx ON foods (is_dish) WHERE is_dish;

-- Skład przepisu: które produkty katalogu i po ile gramów. Wartości odżywcze
-- dania liczy serwer z tych wierszy i zapisuje w kolumnach `foods`, żeby
-- dziennik, wyszukiwarka i edycja gramatury działały tak samo jak dla produktu.
-- RESTRICT na składniku: skasowanie produktu użytego w przepisie musi się
-- odbić z komunikatem, a nie po cichu wydrążyć przepis.
CREATE TABLE IF NOT EXISTS recipe_items (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dish_id  bigint NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
  food_id  bigint NOT NULL REFERENCES foods(id) ON DELETE RESTRICT,
  grams    numeric(7,2) NOT NULL CHECK (grams > 0),
  position int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS recipe_items_dish_idx ON recipe_items (dish_id);
CREATE INDEX IF NOT EXISTS recipe_items_food_idx ON recipe_items (food_id);

-- ── Dziennik posiłków ─────────────────────────────────────────────────────
-- Wartości odżywcze kopiujemy w chwili dodania wpisu, już przeliczone na
-- podaną gramaturę. Powiązanie z katalogiem (food_id) jest tylko informacją
-- o pochodzeniu: późniejsza korekta produktu nie może zmieniać tego, co
-- faktycznie zostało zjedzone w zeszłym miesiącu.
CREATE TABLE IF NOT EXISTS meal_entries (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        date NOT NULL,
  food_id    bigint REFERENCES foods(id) ON DELETE SET NULL,
  name       text NOT NULL,
  grams      numeric(7,2) NOT NULL CHECK (grams > 0),
  kcal       numeric(7,2) NOT NULL CHECK (kcal >= 0),
  protein_g  numeric(6,2) NOT NULL DEFAULT 0,
  carbs_g    numeric(6,2) NOT NULL DEFAULT 0,
  fat_g      numeric(6,2) NOT NULL DEFAULT 0,
  fiber_g    numeric(6,2) NOT NULL DEFAULT 0,
  salt_g     numeric(6,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS meal_entries_user_day_idx ON meal_entries (user_id, day);
-- Godzina posiłku (NULL = nie podano; starsze wpisy jej nie mają). Z niej
-- liczy się odstęp między posiłkami — zalecane minimum to 3 godziny.
ALTER TABLE meal_entries ADD COLUMN IF NOT EXISTS eaten_at time;
-- Identyfikator nadany przez przeglądarkę. Posiłek dodany bez sieci czeka
-- w kolejce i może dojść dwa razy (odpowiedź zgubiona po drodze, ponowienie),
-- więc serwer rozpoznaje go po tym kluczu zamiast dopisywać duplikat.
-- NULL-e się nie kłócą: starsze wpisy i zapisy bez klucza są dozwolone.
ALTER TABLE meal_entries ADD COLUMN IF NOT EXISTS client_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS meal_entries_client_key ON meal_entries (user_id, client_id);

-- ── Lista niewolnika ──────────────────────────────────────────────────────
-- Odwrotność nawyku: rzeczy, od których użytkownik trzyma się z daleka.
-- Nie ma dziennika odhaczeń, bo nie ma czego odhaczać — liczy się sama lista.
CREATE TABLE IF NOT EXISTS avoid_items (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       text NOT NULL CHECK (length(btrim(name)) > 0),
  note       text,
  position   int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS avoid_items_user_idx ON avoid_items (user_id);

-- ── Stabilizacja emocjonalna ──────────────────────────────────────────────
-- Zakładka nie jest „o dołku": problemem jest amplituda emocji, nie kierunek.
-- Trzy tabele: zasady (własne słowa użytkownika, z opcjonalnym źródłem),
-- check-iny (stan + natężenie z godziną — bez pomiaru nie ma czego regulować)
-- i użycia technik (stały identyfikator techniki, nie pozycja w tablicy —
-- to dlatego ta tabela mogła powstać dopiero po przebudowie zakładki).

CREATE TABLE IF NOT EXISTS principles (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text       text NOT NULL CHECK (length(btrim(text)) > 0),
  source     text,                       -- autor / dzieło / „ja do siebie"
  states     text[] NOT NULL DEFAULT '{}', -- do jakich stanów pasuje; pusto = do każdego
  note       text,                       -- dlaczego to u mnie działa
  position   int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS principles_user_idx ON principles (user_id);

-- Lista stanów jest zamknięta i pilnowana tu, nie tylko w kodzie. Rozszerzenie:
--   ALTER TABLE mood_checkins DROP CONSTRAINT IF EXISTS mood_checkins_state_check;
--   ALTER TABLE mood_checkins ADD CONSTRAINT mood_checkins_state_check CHECK (state IN (...));
CREATE TABLE IF NOT EXISTS mood_checkins (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at         timestamptz NOT NULL DEFAULT now(),
  state      text NOT NULL CHECK (state IN ('spokoj','napiecie','zlosc','lek','dolek','nakrecenie')),
  intensity  smallint NOT NULL CHECK (intensity BETWEEN 1 AND 5),
  note       text
);
CREATE INDEX IF NOT EXISTS mood_checkins_user_at_idx ON mood_checkins (user_id, at);

CREATE TABLE IF NOT EXISTS technique_uses (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  technique  text NOT NULL,              -- klucz z frontend/src/stability.js
  at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS technique_uses_user_at_idx ON technique_uses (user_id, at);

-- Gra „Przekonania" (druga strona Stabilizacji): cały postęp jednego konta
-- w jednym dokumencie — pudełka Leitnera per pozycja, ostatnie odpowiedzi,
-- kalibracja pewności. Aplikacja zawsze czyta i zapisuje go w całości, a treść
-- pytań żyje w kodzie (frontend/src/beliefsBank.json), więc tabela per pozycja
-- nic by nie dała. `version` rośnie przy każdym zapisie: zapis ze starszą
-- wersją dostaje 409 i klient scala stan, zamiast nadpisać grę z innego
-- urządzenia.
CREATE TABLE IF NOT EXISTS belief_game (
  user_id    bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data       jsonb NOT NULL,
  version    int NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Kotwice: rzeczy, które historycznie pomagały. Trafiają do sekcji „rozruch".
CREATE TABLE IF NOT EXISTS anchors (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji      text NOT NULL DEFAULT '🎵',
  label      text NOT NULL CHECK (length(btrim(label)) > 0),
  position   int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS anchors_user_idx ON anchors (user_id);

-- ── Plany treningowe ──────────────────────────────────────────────────────
-- Cały plan leży w jednej kolumnie JSONB w formacie „sledzik-plan/1"
-- (shared/planSchema.mjs), bo aplikacja zawsze czyta i zapisuje plan w całości
-- — tydzień, dni, ćwiczenia — i nigdy nie pyta o pojedyncze ćwiczenie. Nazwa
-- zdublowana w kolumnie, żeby lista planów nie musiała parsować JSON-a.
CREATE TABLE IF NOT EXISTS training_plans (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       text NOT NULL CHECK (length(btrim(name)) > 0),
  data       jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS training_plans_user_idx ON training_plans (user_id);

-- Odhaczanie ćwiczeń: jeden wiersz = jedna pozycja z danego dnia — ćwiczenie
-- albo wariant cardio. Wiersz istnieje, gdy jest co pamiętać: odhaczenie
-- (`done`) albo zanotowany ciężar (`max_load`); zdjęcie obu kasuje wiersz.
-- Pozycję wskazuje para (kind, ex_index), bo ćwiczenia i warianty cardio
-- numerowane są niezależnie i oba zaczynają od zera. Nazwa leży obok jako
-- kopia na chwilę zapisu, żeby historia dała się czytać po edycji planu.
CREATE TABLE IF NOT EXISTS plan_exercise_logs (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id    bigint NOT NULL REFERENCES training_plans(id) ON DELETE CASCADE,
  log_date   date NOT NULL,
  day_key    text NOT NULL CHECK (day_key IN ('mon','tue','wed','thu','fri','sat','sun')),
  kind       text NOT NULL DEFAULT 'ex' CHECK (kind IN ('ex','cardio')),
  ex_index   int NOT NULL CHECK (ex_index >= 0),
  ex_name    text NOT NULL,
  done       boolean NOT NULL DEFAULT true,
  max_load   numeric(6,2) CHECK (max_load IS NULL OR max_load >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Trzy kolumny doszły po pierwszym wydaniu tabeli. Na działającej bazie trzeba
-- je dołożyć i przełożyć klucz jednoznaczności na taki z `kind` — inaczej
-- wariant cardio nr 0 i ćwiczenie nr 0 biłyby się o ten sam wiersz.
ALTER TABLE plan_exercise_logs ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'ex' CHECK (kind IN ('ex','cardio'));
ALTER TABLE plan_exercise_logs ADD COLUMN IF NOT EXISTS done boolean NOT NULL DEFAULT true;
ALTER TABLE plan_exercise_logs ADD COLUMN IF NOT EXISTS max_load numeric(6,2) CHECK (max_load IS NULL OR max_load >= 0);
ALTER TABLE plan_exercise_logs DROP CONSTRAINT IF EXISTS plan_exercise_logs_user_id_plan_id_log_date_day_key_ex_inde_key;
CREATE UNIQUE INDEX IF NOT EXISTS plan_exercise_logs_entry_idx
  ON plan_exercise_logs (user_id, plan_id, log_date, day_key, kind, ex_index);
CREATE INDEX IF NOT EXISTS plan_exercise_logs_user_date_idx ON plan_exercise_logs (user_id, log_date);
-- Podpowiedź „ostatnio tyle" pyta o najnowszy zapisany ciężar danej pozycji.
CREATE INDEX IF NOT EXISTS plan_exercise_logs_load_idx
  ON plan_exercise_logs (user_id, plan_id, day_key, kind, ex_index, log_date DESC)
  WHERE max_load IS NOT NULL;
-- Historia ciężarów pyta po nazwie ćwiczenia (progres dotyczy ćwiczenia, nie
-- pozycji w planie), więc indeks musi być po tym samym wyrażeniu co WHERE.
CREATE INDEX IF NOT EXISTS plan_exercise_logs_name_idx
  ON plan_exercise_logs (user_id, lower(btrim(ex_name)), log_date DESC)
  WHERE max_load IS NOT NULL;

-- Wyliczenia BMI i zapotrzebowania z zakresem dat. Każde wyliczenie
-- obowiązuje od `valid_from` do dnia przed następnym — limit kaloryczny dnia
-- w kalendarzu bierze się z wyliczenia, które było wtedy w mocy, a nie
-- z ostatniego. Wiersz trzyma dane wejściowe; BMI, PPM, CPM i makro liczy
-- serwer przy odczycie (routes/profile.js), tak jak dotąd dla profilu.
-- Jedno wyliczenie na dzień: ponowne liczenie z tą samą datą zastępuje je.
CREATE TABLE IF NOT EXISTS profile_calcs (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  valid_from date NOT NULL,
  weight_kg  numeric(5,2) NOT NULL CHECK (weight_kg > 0),
  height_cm  numeric(5,2) NOT NULL CHECK (height_cm > 0),
  age_years  int          NOT NULL CHECK (age_years > 0 AND age_years < 130),
  sex        char(1)      NOT NULL CHECK (sex IN ('M','F')),
  activity   smallint     NOT NULL DEFAULT 1 CHECK (activity BETWEEN 0 AND 4),
  neck_cm    numeric(5,2) CHECK (neck_cm  BETWEEN 20 AND 70),
  waist_cm   numeric(5,2) CHECK (waist_cm BETWEEN 40 AND 200),
  hips_cm    numeric(5,2) CHECK (hips_cm  BETWEEN 50 AND 200),
  created_at timestamptz  NOT NULL DEFAULT now(),
  UNIQUE (user_id, valid_from)
);

-- Jednorazowe przeniesienie dotychczasowego profilu do wyliczeń. Profil
-- obowiązywał dla całego kalendarza, więc dostaje datę pierwszego wpisu
-- posiłku (albo zapisu profilu, jeśli wcześniejsza) — po wdrożeniu kalendarz
-- wygląda tak samo jak przed nim. Znacznik calcs_migrated_at sprawia, że
-- ponowne nałożenie schematu (każde wdrożenie) nie przywraca wyliczenia,
-- które użytkownik potem usunął.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS calcs_migrated_at timestamptz;
WITH moved AS (
  UPDATE profiles SET calcs_migrated_at = now()
   WHERE calcs_migrated_at IS NULL
     AND weight_kg IS NOT NULL AND height_cm IS NOT NULL AND age_years IS NOT NULL AND sex IS NOT NULL
  RETURNING user_id, weight_kg, height_cm, age_years, sex, activity, neck_cm, waist_cm, hips_cm, updated_at
)
INSERT INTO profile_calcs (user_id, valid_from, weight_kg, height_cm, age_years, sex, activity, neck_cm, waist_cm, hips_cm)
SELECT m.user_id,
       LEAST(m.updated_at::date, COALESCE((SELECT min(day) FROM meal_entries e WHERE e.user_id = m.user_id), m.updated_at::date)),
       m.weight_kg, m.height_cm, m.age_years, m.sex, m.activity, m.neck_cm, m.waist_cm, m.hips_cm
  FROM moved m
ON CONFLICT (user_id, valid_from) DO NOTHING;

-- Administrator instancji: jedyne konto, które może poprawiać i kasować
-- produkty wspólne (pobrane z Open Food Facts). Pozostali zapisują własną
-- wersję produktu (foods.copied_from). Gdy żadnego administratora jeszcze
-- nie ma, zostaje nim najstarsze konto — przy wdrożeniu na istniejącą
-- instancję to jej właściciel. Kolejnych nadaje create-user.sh --admin.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;
UPDATE users SET is_admin = true
 WHERE id = (SELECT min(id) FROM users)
   AND NOT EXISTS (SELECT 1 FROM users WHERE is_admin);

-- Własna wersja produktu wspólnego: prywatna kopia (source 'custom'), która
-- zasłania oryginał w katalogu właściciela kopii. Oryginał zostaje dla innych.
ALTER TABLE foods ADD COLUMN IF NOT EXISTS copied_from bigint REFERENCES foods(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS foods_user_copy_key ON foods (user_id, copied_from) WHERE copied_from IS NOT NULL;

-- Oznaczenie „gotowe danie” na produkcie wspólnym należy do konta, które je
-- ustawiło — inaczej jedno konto zmieniałoby listę dań wszystkim. Na własnych
-- produktach i przepisach zostaje kolumna foods.is_dish.
CREATE TABLE IF NOT EXISTS food_dish_flags (
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  food_id bigint NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, food_id)
);
-- Przeniesienie dotychczasowych globalnych oznaczeń: dostaje je każde
-- istniejące konto (do tej pory widziały je wszystkie), a wiersz wspólny
-- traci flagę — więc ponowne nałożenie schematu nic już nie przenosi.
INSERT INTO food_dish_flags (user_id, food_id)
SELECT u.id, f.id FROM foods f CROSS JOIN users u
 WHERE f.user_id IS NULL AND f.is_dish
ON CONFLICT DO NOTHING;
UPDATE foods SET is_dish = false WHERE user_id IS NULL AND is_dish;
