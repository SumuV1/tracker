// Katalog produktów przy wielu kontach — fragmenty SQL wspólne dla tras
// foods, recipes i off. Argument to numer parametru z id użytkownika ("$1").
//
//  • produkty wspólne (user_id IS NULL: wbudowane i z Open Food Facts) widzi
//    każdy, własne (custom, recipe) — tylko właściciel;
//  • własna wersja produktu wspólnego (copied_from) zasłania oryginał
//    w katalogu swojego właściciela;
//  • „gotowe danie” na produkcie wspólnym to oznaczenie konta
//    (food_dish_flags), na własnym — kolumna foods.is_dish.

export const VISIBLE = u => `(foods.user_id IS NULL OR foods.user_id = ${u})`;

export const NOT_SHADOWED = u =>
  `NOT EXISTS (SELECT 1 FROM foods own WHERE own.user_id = ${u} AND own.copied_from = foods.id)`;

export const IS_DISH = u =>
  `(CASE WHEN foods.user_id IS NULL
         THEN EXISTS (SELECT 1 FROM food_dish_flags d WHERE d.food_id = foods.id AND d.user_id = ${u})
         ELSE foods.is_dish END)`;
