# Rezerwacje

Formularz zapisuje prośby w Supabase. Zapytanie pozostaje `pending`, dopóki administrator nie zaakceptuje go w `admin.html`. Tylko zapytania ze statusem `accepted` blokują termin. Domek 01 i Domek 02 są osobnymi zasobami; sala może być rezerwowana na ten sam dzień.

## Konfiguracja Supabase

1. Utwórz projekt Supabase i uruchom zawartość `supabase/schema.sql` w SQL Editor. Jeśli projekt już działa, uruchom zaktualizowany plik ponownie — dodaje on funkcję `get_public_availability` potrzebną do kalendarza.
2. W ustawieniach Auth wyłącz publiczną rejestrację użytkowników. Administrator ma być utworzony przez właściciela projektu.
3. Utwórz lub zaproś konto administratora w Supabase Auth, a następnie przypisz jego UUID:

   ```sql
   insert into public.booking_admins (user_id)
   select id from auth.users where email = 'adres-administratora@example.com'
   on conflict do nothing;
   ```

4. W `booking-config.js` wpisz project URL i **anon/public key** z ustawień API projektu:

   ```js
   export const SUPABASE_URL = "https://twoj-projekt.supabase.co";
   export const SUPABASE_ANON_KEY = "twoj-anon-public-key";
   ```

   Nie umieszczaj w pliku `service_role` key ani hasła administratora. Uprawnienia i widoczność danych są ograniczone przez RLS oraz funkcje SQL.
5. Wdróż stronę na hostingu HTTPS obsługującym pliki statyczne. Otwórz `admin.html`, zaloguj się utworzonym kontem i sprawdź zgłoszenia testowe.

## Obsługa

- Prośba z formularza nie blokuje terminu. Administrator może ją zaakceptować albo odrzucić.
- Publiczny kalendarz pokazuje wyłącznie zaakceptowane terminy. Korzysta z ograniczonej funkcji SQL zwracającej tylko obiekt i daty; nie otrzymuje danych kontaktowych gości ani dostępu do odczytu tabeli zgłoszeń.
- Dopóki aktualny `supabase/schema.sql` nie zostanie uruchomiony w istniejącym projekcie, kalendarz pokaże komunikat o konfiguracji. Formularz nadal przyjmie prośbę, ale gospodarz musi wtedy sprawdzić dostępność ręcznie.
- Akceptacja sprawdza ponownie kolizje w bazie i jest atomowa dla danego obiektu. Gdy ktoś wcześniej zaakceptował nakładający się termin, operacja zostanie odrzucona.
- Daty pobytu w domku są liczone jako przyjazd włącznie i wyjazd bez tego dnia. Dla sali można wybrać ten sam dzień początku i końca.
- Po zmianie statusu panel udostępnia przygotowaną wiadomość `mailto:`; trzeba ją jeszcze wysłać z programu pocztowego.
- Panel nie wysyła automatycznych powiadomień. Do automatycznych e-maili potrzebna będzie osobna konfiguracja dostawcy poczty i jego sekretów po stronie serwera.

## Przed uruchomieniem publicznym

Formularz zbiera imię i nazwisko, e-mail, opcjonalny telefon, termin, liczbę osób i wiadomość. Właściciel powinien uzupełnić politykę prywatności o cel i okres przechowywania tych danych oraz skonfigurować ochronę antyspamową i kopie zapasowe projektu Supabase. Nie wpisuj danych gości do publicznych zgłoszeń testowych.
