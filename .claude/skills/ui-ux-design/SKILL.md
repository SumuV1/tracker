---
name: ui-ux-design
description: Use when the visual layer or the user experience of an interface is the point of the task — designing or redesigning a view, fixing how it looks or flows, or judging whether it is good — "popraw wygląd", "zrób to ładniej", "przeprojektuj widok", "uporządkuj układ", "rozjeżdża się", "wychodzi poza kontener", "proporcje", "za ciasno", "za dużo pustego miejsca", "hierarchia", "odstępy", "typografia", "kolory", "kontrast", "czytelność", "UX", "ścieżka użytkownika", "za dużo kliknięć", "user flow", "make it look better", "polish the UI", "visual hierarchy", "spacing", "design review", "redesign this screen". Also load BEFORE building any new user-facing view and before reporting a UI change as done. Pair with mobile-web-design when the view is used on a phone. Not for component architecture, state or data fetching (use frontend-dev), not for charts (use dataviz), and not for claude.ai Artifacts (use artifact-design).
---

# Warstwa wizualna i UX

Dobry interfejs to taki, w którym użytkownik nie musi myśleć: widzi, co jest
najważniejsze, wie, co zrobić dalej, a nic się nie rozjeżdża. Ten skill to
procedura, nie lista życzeń: **projektuj → wyrenderuj → zmierz → popraw**, aż
pomiar jest czysty. Wygląd ocenia się na obrazie i w liczbach, nigdy z samego kodu.

## Krok 1 — Zrozum zadanie użytkownika, nie ekran

Zanim ruszysz piksel, odpowiedz sobie (pytaj użytkownika tylko, gdy kontekst
naprawdę nie wystarcza):

1. **Jaka jest jedna główna czynność** w tym widoku? Ona dostaje największy,
   najbardziej kontrastowy element. Druga czynność jest wyraźnie słabsza,
   trzecia schodzi do menu albo widoku edycji.
2. **W jakiej kolejności użytkownik myśli?** Kolejność w UI ma odpowiadać
   kolejności decyzji (np. „o której jem” → „co jem”, a nie odwrotnie).
   Jeśli decyzja A zmienia sens decyzji B, A idzie pierwsza, osobnym krokiem.
3. **Co jest nieodwracalne?** Usuwanie nie stoi obok głównej akcji ani pod
   kciukiem „z rozpędu” — trafia do widoku edycji, z potwierdzeniem.
4. **Co widzi przy pustych danych, przy błędzie i przy 50 pozycjach?**
   Zaprojektuj te stany od razu, nie „później”.

Pisz to krótko w odpowiedzi tylko wtedy, gdy wybór nie jest oczywisty.

## Krok 2 — Rozpoznaj system wizualny projektu

- Znajdź tokeny/stałe (kolory, powierzchnie, skalę odstępów, fonty, promienie,
  breakpointy) i **używaj ich**. Nowa wartość tylko wtedy, gdy żadna istniejąca
  nie pasuje — i wtedy nazwij ją i połóż obok pozostałych.
- Znajdź 2–3 istniejące widoki tego samego typu (lista, formularz, karta,
  arkusz od dołu) i wzoruj się na nich. Spójność z resztą aplikacji jest
  ważniejsza niż lokalnie „ładniejsze” rozwiązanie.
- Jeśli user prosi o zmianę stylu w jednym miejscu, sprawdź, czy ten sam
  wzorzec nie żyje gdzie indziej (bliźniacza lista, wariant cardio obok
  ćwiczenia) — popraw wszystkie wystąpienia albo powiedz, czemu nie.

## Krok 3 — Zaprojektuj

Szczegółowe reguły (typografia, odstępy, kolor, stany, przepływy, mikroteksty,
gesty) są w `references/principles.md` — **przeczytaj ten plik przy nowym
widoku, przebudowie albo ocenie UX**. Przy drobnej poprawce wystarczą zasady
poniżej.

- **Proporcje z siatki, nie z przypadku.** Elementy w rzędzie rozkładaj
  świadomie: kolumny `minmax(0, Nfr)` dla treści, `auto` dla przycisków
  o stałej szerokości. To samo pole ma stać w tym samym miejscu w każdej
  karcie listy.
- **Nic nie wychodzi poza kontener.** Każde dziecko flex/grid z tekstem ma
  `minWidth: 0`. Długi tekst ma zdecydowaną strategię: zawija się
  (`overflowWrap: anywhere`) albo ucina z „…” i pełną treścią w `title`.
  Liczby w polach mierz dla najgorszego realnego przypadku (np. „1022,5”).
- **Zmień układ, zanim zmniejszysz.** Jeśli coś się nie mieści, przenieś to
  (druga linia, pod spód, do rozwinięcia), a dopiero na końcu zmniejszaj font.
- **Jedna rzecz krzyczy.** Na ekran przypada najwyżej jeden element
  w pełnym kolorze akcentu. Ostrzeżenie (czerwień) jest zarezerwowane dla
  rzeczy, na które użytkownik naprawdę ma zareagować.
- **Mniej na wierzchu.** Opis, szczegóły, rzadkie akcje → sekcja rozwijana
  albo widok edycji. Na liście zostaje to, czego używa się w trakcie czynności.

## Krok 4 — Wyrenderuj i zmierz (obowiązkowe)

Kod, który „powinien wyglądać dobrze”, nie jest wynikiem. Wynikiem jest zrzut
i czysty pomiar.

1. Uruchom aplikację w izolowanym środowisku z **realistycznymi danymi**
   (długie nazwy, duże liczby, historia, pusty stan osobno). Puste widoki nie
   pokazują problemów.
2. Uruchom prawdziwy Chrome (jsdom nie liczy layoutu). Na tym hoście:
   ```bash
   podman run --rm -d --name ui-chrome --network host docker.io/zenika/alpine-chrome \
     --no-sandbox --headless --remote-debugging-port=9233 about:blank
   ```
   i `puppeteer-core` w katalogu roboczym poza repo. Restartuj kontener przed
   każdą serią zrzutów (po kilku przebiegach screenshoty zaczynają się wieszać).
3. Przepuść widok przez `scripts/layout-audit.mjs` (opis użycia na górze pliku)
   na szerokościach **320, 360, 390, 768, 1280** (+ 1600, jeśli układ ma
   tryb szeroki), w stanie zwiniętym i rozwiniętym (otwarte sekcje, edycja,
   okna). Skrypt zgłasza: wyjście poza kartę/ekran, poziome przewijanie strony,
   ucięty i wylewający się tekst, liczby niemieszczące się w polach, cele
   dotyku < 44 px na telefonie i tekst o kontraście < 4,5:1.
4. Obejrzyj zrzuty sam (`Read` na PNG) — pomiar nie widzi brzydoty: nierówne
   odstępy, złej hierarchii, wizualnego bałaganu, „pływających” elementów.
5. **Popraw i powtórz**, aż pomiar jest czysty, a zrzut dobry. Nie zgłaszaj
   gotowości po pierwszej iteracji, jeśli coś zostało — użytkownik tego
   wprost oczekuje („poprawiaj, aż wszystkie będą dopasowane”).

Interakcje (gesty, przewijanie, przejścia między krokami) sprawdzaj
skryptem, który je wykonuje — patrz „Gesty” w `references/principles.md`.

## Krok 5 — Zanim powiesz „gotowe”

- Przeczytaj własny diff jak recenzent wizualny: czy każda nowa liczba
  (px, kolor) ma powód? Czy nie powstał drugi, prawie identyczny styl obok
  istniejącego?
- Raport dla użytkownika: co się zmieniło **z jego perspektywy** (co widzi,
  co klika), jakie szerokości i stany sprawdziłeś, co poprawiłeś po pomiarze,
  i czego nie dało się zweryfikować. Artefakty środowiska testowego
  (np. dziwne glify fontu w kontenerze, format 12 h w angielskim Chrome)
  nazwij jako artefakty, nie jako błędy aplikacji — ale jeśli realny
  użytkownik może trafić na to samo (np. 12 h na telefonie po angielsku),
  zaprojektuj pod to.
- Posprzątaj środowisko testowe (kontenery, sieć, obrazy z tagiem testowym).
