# Zasady rzemiosła UI/UX

Czytaj przy nowym widoku, przebudowie albo ocenie. Każda sekcja to reguły
z progami — jeśli łamiesz próg, miej powód i powiedz go.

## Hierarchia i układ

- Kolejność ważności = kolejność czytania (góra → dół, lewo → prawo) =
  kolejność rozmiaru/kontrastu. Jeśli trzy rzeczy są „tak samo ważne”,
  żadna nie jest — wybierz jedną.
- Grupuj bliskością, nie ramkami: odstęp wewnątrz grupy wyraźnie mniejszy
  niż między grupami (np. 4–8 px w grupie, 12–16 px między grupami,
  24+ px między sekcjami). Ramka/tło dopiero, gdy bliskość nie wystarcza.
- Skala odstępów to kilka wartości (np. 4, 6, 8, 10, 12, 16, 20, 24), nie
  dowolne liczby. Ten sam typ odstępu ma tę samą wartość w całym widoku.
- Wyrównanie: jedna lewa krawędź treści na kartę. Element, który „prawie”
  się wyrównuje (2–3 px różnicy), wygląda gorzej niż wyraźnie przesunięty.
- Wiersz listy: nazwa (najmocniejsza) → metadane w drugiej linii (słabsze,
  mniejsze) → akcje po prawej, o stałej szerokości. Metadane, które
  zabierają szerokość nazwie (znaczki, godziny), idą do drugiej linii.
- Rząd pól o różnej treści: CSS grid z kolumnami `minmax(0, 1.2fr)
  minmax(0, 1fr) auto` zamiast `flex-wrap` — wrap przy wąskim ekranie łamie
  się w przypadkowych miejscach i rozjeżdża wyrównanie między kartami.
- Podpisy pól nad polem, gdy obok nie ma miejsca na telefonie; wtedy
  wszystkie pola w rzędzie mają podpis nad sobą i równe wysokości kontrolek
  (`alignItems: end`).

## Typografia

- 3–4 rozmiary na widok wystarczą (np. 17 tytuł / 13–14 treść / 11–12
  metadane / 9–10 etykiety wersalikami). Hierarchię rób wagą i kolorem,
  zanim sięgniesz po kolejny rozmiar.
- Treść ≥ 12 px, nigdy poniżej 10 px nawet dla etykiet. Pola tekstowe na
  telefonie: zastanów się nad 16 px (Safari powiększa stronę przy mniejszym).
- Liczby w kolumnach i licznikach: `font-variant-numeric: tabular-nums`,
  żeby nie skakały.
- Wysokość linii: 1.2–1.35 dla tytułów i jednolinijkowców, 1.5–1.6 dla
  akapitów.
- Długość linii akapitu ≤ ~70 znaków; na szerokim ekranie ogranicz
  `maxWidth` kontenera tekstu zamiast rozciągać go na 1200 px.

## Kolor i kontrast

- Tekst ≥ 4,5:1 do tła (duży/pogrubiony ≥ 3:1); elementy interfejsu
  (ramki pól, ikony stanu) ≥ 3:1. Liczy się tło **pod tekstem**, także
  gradient strony — tekst bez własnej powierzchni na gradiencie mierz na
  jego wysokości.
- Kolor nigdy nie jest jedynym nośnikiem znaczenia: czerwień „za wcześnie”
  ma też ikonę (⏳) i słowo; zrobione ma też ✓ i przekreślenie.
- Semantyka kolorów stała w całej aplikacji: czerwień = problem/ostrzeżenie
  /usuwanie, zieleń = OK/zrobione, akcent dnia/kategorii = przynależność.
  Nie używaj czerwieni dekoracyjnie.
- Stan ostrzegawczy obejmuje cały ciąg: pole (ramka + tło), komunikat
  (`role="alert"`, co jest nie tak + kiedy będzie dobrze) i przycisk akcji
  (zmienia kolor i tekst, np. „Dodaj mimo to”). Ostrzeżenie, które nie
  blokuje, mówi to tekstem przycisku.

## Stany — każdy element ma wszystkie

hover, focus-visible, active, disabled (z wyjaśnieniem, dlaczego), loading,
empty (co zrobić, żeby nie było pusto), error (co poszło nie tak + jak
naprawić), zrobione/zaznaczone, przyszłe/niedostępne (np. dzień, którego
jeszcze nie ma — przycisk zablokowany i podpisany słowami).

## Przepływy i formularze

- Kolejność kroków = kolejność decyzji. Gdy pierwsza decyzja zmienia ocenę
  dalszych (godzina posiłku → czy to nie za wcześnie), zrób z niej osobny,
  pierwszy krok z natychmiastową informacją zwrotną.
- Wartości domyślne oszczędzają kliknięcia, ale nie zmyślają: „teraz” dla
  dzisiejszego wpisu tak, dla wczorajszego nie.
- Czynność powtarzalna (kilka produktów do jednego posiłku) nie zamyka okna
  po każdym kroku: pokaż listę „już dodane”, sumę i wyraźne „Gotowe”.
- Pozwól zmienić decyzję, dopóki nic od niej nie zależy; potem pokaż, gdzie
  się ją poprawia.
- Walidacja przy polu, w momencie wpisywania, słowami („Wpisz ilość większą
  od zera”), nie czerwoną ramką bez opisu.
- Akcja destrukcyjna: dwuetapowa („Usuń” → „Na pewno?”), w widoku edycji,
  nie na liście obok głównej akcji.

## Mikroteksty

- Po polsku, gramatycznie, bez form rodzajowych („możesz”, nie „chciałbyś”).
- Konkret zamiast ogólnika: „Od poprzedniego (14:20) minęło 40 min —
  zalecane 3 h, czyli od 17:20”, nie „Za wcześnie!”.
- Przycisk mówi, co się stanie („Dodaj do posiłku”, „Dalej — wybierz
  produkty →”), nie „OK”/„Zatwierdź”.
- Etykieta pola krótka i od strony użytkownika („max dziś”, „ostatnio”).

## Gesty i przewijanie

- Jedno przewijanie na oś: pion przewija rodzic, poziom osobny kontener.
  Strona nigdy nie przewija się w poziomie.
- Natywny `scroll-snap` przy szybkim ruchu potrafi przeskoczyć kilka stron
  mimo `scroll-snap-stop: always`. Gdy „jeden gest = jeden krok” jest
  wymaganiem, zrób własny gest: `touch-action: pan-y` na kontenerze, kierunek
  ustalany po pierwszych ~8 px, próg 20% szerokości albo szybki ruch,
  krótki ruch wraca na miejsce; gładzik obsłuż przez `wheel` z `deltaX`
  i przerwą między gestami.
- Element przycięty przez `overflow: hidden` (kropka „teraz” na krawędzi
  taśmy) przenieś poza przycinany kontener.
- Testuj gesty w Chrome zdarzeniami dotyku krok po kroku
  (`page.touchscreen.touchStart/Move/End`); `Input.synthesizeScrollGesture`
  z `touch` w headless bywa martwy i daje fałszywe „nie działa”. Sprawdź:
  wolny ruch, szybki ruch, za krótki ruch, pion, skos, przejście przez brzeg.

## Kontrolki przeglądarki

- `input type=time/date` mają szerokość zależną od języka systemu (12 h
  „03:00 PM” jest szersze niż „15:00”) — `width: auto` + `minWidth`, nie
  sztywna szerokość.
- `input type=number` bez szerokości narzuca ~150 px i rozpycha siatki.
- `width: 100%` + padding wymaga `box-sizing: border-box`.

## Cele dotyku (telefon)

- Cel ≥ 44 × 44 px. W tym projekcie pilnuje tego globalna reguła
  `min-height: 44px` w `frontend/index.html` (≤ 640 px) — nowe przyciski
  dostają ją same; szerokość < 44 (ikony, ‹ ›) ustawiaj u siebie.
- **Nie dawaj globalnego `min-width`**: nadpisuje `min-width: auto` elementów
  flex i chipy w przewijanym rzędzie ściskają się poniżej swojego tekstu.
- Drobny znacznik w gęstym wierszu (godzina, „obowiązkowy”, chip) →
  `data-tap="pad"`: wygląd zostaje, niewidoczne `::after` daje 44 × 44.
  Powiększenie samego znacznika rozdyma kartę (lista nawyków urosła 3×).
- Element, którego rozmiar niesie dane (blok w osi czasu = czas trwania,
  kratka kalendarza) → `data-tap="free"`; audyt liczy je osobno.
- Link w środku zdania jest wyjątkiem (WCAG 2.5.8) — audyt go pomija.
