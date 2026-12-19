#!/usr/bin/env python3
"""Writes the landing page's legal pages in English and Polish (ADR-087):

    site/terms.html      site/pl/terms.html      terms of use, with the legal notice (#notice)
    site/privacy.html    site/pl/privacy.html    privacy policy, with the cookie notice (#cookies)
    site/security.html   site/pl/security.html   how to report a vulnerability, how to check a download
    site/licences.html   site/pl/licences.html   open-source components, generated from SBOM/sbom.json

The texts are drafts written for the beta. They state what the site and the app actually do (checked against the
source: no cookies or storage on the site, no telemetry in the app, the opt-in MusicBrainz lookup) and say plainly
what is still missing (the operator's name and address, governing law, a lawyer's review). Run with --check to fail
when a page is out of date (for example after tools/sbom.py changed the SBOM).
"""
import html
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
UPDATED = {"en": "19 December 2026", "pl": "19 grudnia 2026"}
REPO = "https://github.com/Bienos/SUBMOTIF"
# The operator's details. Required before a public or commercial release (GDPR Art. 13(1)(a); Polish Act on providing
# services by electronic means, Art. 5: name, address and e-mail of the provider). Fill in all three, then re-run this tool.
# Applicable law, owner's choice (19 Dec 2026): "no country, Europe". A contract still needs one national law behind
# EU law, so the clause names EU law plus the law of the EU member state where the operator is established, and keeps
# the consumer's own mandatory protections and courts.
LAW_EN = ("These terms are governed by European Union law and, where a national law is needed, by the law of the EU member state "
          "in which the operator of SUBMOTIF is established. If you are a consumer, nothing here removes the protection of the "
          "mandatory consumer law of the country where you live, and you can bring a claim before the courts there.")
LAW_PL = ("Te warunki podlegają prawu Unii Europejskiej, a tam, gdzie potrzebne jest prawo krajowe, prawu państwa członkowskiego UE, "
          "w którym ma siedzibę wydawca SUBMOTIF. Jeśli jesteś konsumentem, nic tutaj nie odbiera Ci ochrony wynikającej z bezwzględnie "
          "obowiązujących przepisów konsumenckich kraju, w którym mieszkasz, i możesz dochodzić roszczeń przed tamtejszymi sądami.")
OPERATOR = {"name": None, "address": None, "email": None}

T = {
    "en": {
        "skip": "Skip to content", "legal": "Legal", "back": "Back to SUBMOTIF", "updated": "Last updated",
        "draft": "Draft for the beta. It has not yet been reviewed by a lawyer.",
        "nav": {"terms": "Terms", "privacy": "Privacy", "security": "Security", "licences": "Licences"},
        "lang": ("Language", "English", "Polski"), "navl": "Legal pages", "copy": "© 2026 The SUBMOTIF developers.",
    },
    "pl": {
        "skip": "Przejdź do treści", "legal": "Informacje prawne", "back": "Wróć do SUBMOTIF", "updated": "Ostatnia zmiana",
        "draft": "Wersja robocza na czas bety. Nie została jeszcze sprawdzona przez prawnika.",
        "nav": {"terms": "Warunki", "privacy": "Prywatność", "security": "Bezpieczeństwo", "licences": "Licencje"},
        "lang": ("Język", "English", "Polski"), "navl": "Strony prawne", "copy": "© 2026 Twórcy SUBMOTIF.",
    },
}

PAGES = {}

# ------------------------------------------------------------------------------------------------ terms of use
PAGES["terms"] = {
    "en": ("Terms of use", "The terms for downloading and using the SUBMOTIF beta and this website.", f"""
<p class="lead">These terms cover the SUBMOTIF beta you can download from this site and the site itself. By downloading or using the beta you agree to them. Nothing here limits the rights you have by law as a consumer.</p>
<h2 id="notice">1. Who publishes SUBMOTIF (legal notice)</h2>
<p>SUBMOTIF is a provisional name for DJ software developed independently and published on this website and on <a href="{REPO}">GitHub</a>. It is not affiliated with any DJ equipment maker or music service.</p>
{{NOTICE_EN}}
<h2>2. What the beta is</h2>
<p>The beta is an early version, offered free of charge so you can try it, practise with it and tell us what works. It has been tested on one Linux machine with generated test tracks; it has not been proven with real sound cards, controllers or libraries (see <a href="index.html#status">Where it stands</a>). Do not rely on it for a paid gig or a live broadcast.</p>
<p>We may change the beta, stop offering it, or replace it with a new version at any time. A beta may stop working when a later version is released.</p>
<h2>3. Your licence to use it</h2>
<p>The licence for SUBMOTIF itself has not been decided yet. Until it is, you may download the beta, install it on computers you use, and use it to plan, practise and record your own mixes. Please do not sell it, offer modified installers, or remove its notices.</p>
<p>SUBMOTIF includes open-source components. Each one stays under its own licence, which these terms do not change. The list is on the <a href="licences.html">open-source licences</a> page.</p>
<h2>4. Your music</h2>
<p>SUBMOTIF does not supply, download or stream music. It works only with files you choose, and it does not upload them anywhere. You are responsible for having the right to use the music you import, and for any licence needed to play it in public, broadcast it or publish a recorded mix.</p>
<h2>5. No warranty</h2>
<p>The beta is provided as it is, without any promise that it is free of errors, fit for a particular purpose or always available, to the extent the law allows. Keep backups of your music and your library folder. Check the SHA-256 checksum of a download before you install it.</p>
<h2>6. Liability</h2>
<p>To the extent the law allows, we are not liable for indirect or consequential loss, such as a lost booking, lost income or lost data, arising from the beta or this site. Nothing in these terms limits liability that cannot be limited by law, including for death or personal injury caused by negligence, or for fraud.</p>
<h2>7. This website</h2>
<p>The site explains the software. Its demonstrations are illustrations. They name real tracks as examples of music you might own; tempo, key and length are as SongBPM (Spotify data) lists them, energy values are estimates, and the waveforms are drawn from a beat pattern, not from the recordings. The artists and labels are not involved with SUBMOTIF and do not endorse it. If you are a rights holder and want a track removed from these examples, open an issue and we will remove it. The loop maker uses your browser&rsquo;s own sound engine, not SUBMOTIF&rsquo;s.</p>
<h2>8. Names and trademarks</h2>
<p>Product, company, artist and track names mentioned on this site belong to their owners and are used only to describe compatibility, file formats or example music. Their mention does not mean they endorse SUBMOTIF.</p>
<h2>9. What you need</h2>
<p>To read this site: a current version of Chrome, Edge, Firefox or Safari. The demonstrations and the loop maker need JavaScript, and the loop maker needs sound output. To run the beta: a Mac with Apple silicon (M1 or newer), or a 64-bit PC with Windows 10 or 11 and the Microsoft runtimes listed on the download card.</p>
<h2>10. Your content</h2>
<p>Neither the site nor the app lets you publish anything, and nothing you do in the app is sent to us. Please do not use SUBMOTIF to play or share music you have no right to use.</p>
<h2>11. Complaints and contact</h2>
<p>If something does not work as described, tell us {{CONTACT_EN}}, with what happened, the version and your system. We answer within 14 days. A complaint does not affect your statutory rights.</p>
<h2>12. Ending</h2>
<p>There is no account or contract to cancel: you can stop using the beta at any time by uninstalling it. We may stop offering a beta at any time, as section 2 says.</p>
<h2>13. Changes and applicable law</h2>
<p>We will update these terms when the beta, the licence or the operator details change, and change the date at the top. The version on this page is the one that applies. {{LAW_EN}}</p>
"""),
    "pl": ("Warunki korzystania", "Warunki pobierania i używania bety SUBMOTIF oraz tej strony.", f"""
<p class="lead">Te warunki dotyczą bety SUBMOTIF, którą możesz pobrać z tej strony, oraz samej strony. Pobierając albo używając bety, akceptujesz je. Nic tutaj nie ogranicza praw, które przysługują Ci z mocy prawa jako konsumentowi.</p>
<h2 id="notice">1. Kto publikuje SUBMOTIF (nota prawna)</h2>
<p>SUBMOTIF to robocza nazwa niezależnie rozwijanego oprogramowania dla DJ-ów, publikowanego na tej stronie i na <a href="{REPO}">GitHubie</a>. Nie jest powiązane z żadnym producentem sprzętu DJ-skiego ani serwisem muzycznym.</p>
{{NOTICE_PL}}
<h2>2. Czym jest beta</h2>
<p>Beta to wczesna wersja, udostępniona bezpłatnie, żebyś mógł ją wypróbować, ćwiczyć na niej i powiedzieć nam, co działa. Została przetestowana na jednym komputerze z Linuksem, na wygenerowanych utworach testowych; nie sprawdzono jej z prawdziwymi kartami dźwiękowymi, kontrolerami ani bibliotekami (zobacz <a href="index.html#status">Stan prac</a>). Nie polegaj na niej przy płatnym występie ani transmisji na żywo.</p>
<p>Możemy w każdej chwili zmienić betę, przestać ją udostępniać albo zastąpić nową wersją. Beta może przestać działać po wydaniu kolejnej wersji.</p>
<h2>3. Twoja licencja</h2>
<p>Licencja samego SUBMOTIF nie została jeszcze ustalona. Do tego czasu możesz pobrać betę, zainstalować ją na komputerach, których używasz, i używać jej do planowania, ćwiczenia i nagrywania własnych miksów. Nie sprzedawaj jej, nie udostępniaj zmodyfikowanych instalatorów i nie usuwaj jej informacji o licencjach.</p>
<p>SUBMOTIF zawiera komponenty open source. Każdy z nich pozostaje na własnej licencji, której te warunki nie zmieniają. Lista jest na stronie <a href="licences.html">licencji open source</a>.</p>
<h2>4. Twoja muzyka</h2>
<p>SUBMOTIF nie dostarcza, nie pobiera i nie streamuje muzyki. Działa tylko na plikach, które wybierzesz, i nigdzie ich nie wysyła. Odpowiadasz za to, żeby mieć prawo do używania importowanej muzyki, oraz za licencje potrzebne do publicznego odtwarzania, transmisji albo publikacji nagranego miksu.</p>
<h2>5. Brak gwarancji</h2>
<p>W granicach dozwolonych przez prawo beta jest dostarczana w stanie, w jakim jest, bez zapewnień, że jest wolna od błędów, nadaje się do określonego celu albo jest zawsze dostępna. Rób kopie zapasowe muzyki i folderu biblioteki. Przed instalacją sprawdź sumę kontrolną SHA-256 pobranego pliku.</p>
<h2>6. Odpowiedzialność</h2>
<p>W granicach dozwolonych przez prawo nie odpowiadamy za szkody pośrednie ani wynikowe, takie jak utracony występ, utracony dochód czy utracone dane, wynikające z bety albo tej strony. Nic w tych warunkach nie ogranicza odpowiedzialności, której prawo nie pozwala ograniczyć, w tym za śmierć lub uszkodzenie ciała z powodu zaniedbania albo za oszustwo.</p>
<h2>7. Ta strona</h2>
<p>Strona wyjaśnia oprogramowanie. Jej demonstracje są ilustracjami. Wymieniają prawdziwe utwory jako przykłady muzyki, którą możesz mieć; tempo, tonacja i długość pochodzą z SongBPM (dane Spotify), wartości energii są szacunkowe, a przebiegi są rysowane ze schematu beatów, nie z nagrań. Artyści i wytwórnie nie są związani z SUBMOTIF i go nie popierają. Jeśli jesteś właścicielem praw i chcesz, żeby utwór zniknął z tych przykładów, załóż zgłoszenie, a usuniemy go. Narzędzie do pętli używa silnika dźwięku Twojej przeglądarki, nie silnika SUBMOTIF.</p>
<h2>8. Nazwy i znaki towarowe</h2>
<p>Nazwy produktów, firm, artystów i utworów wymienione na tej stronie należą do ich właścicieli i służą tylko do opisania zgodności, formatów plików albo przykładowej muzyki. Ich wymienienie nie oznacza, że popierają SUBMOTIF.</p>
<h2>9. Czego potrzebujesz</h2>
<p>Do czytania tej strony: aktualnej wersji Chrome, Edge, Firefoksa albo Safari. Demonstracje i narzędzie do pętli wymagają JavaScriptu, a narzędzie do pętli także wyjścia dźwięku. Do uruchomienia bety: Maca z procesorem Apple silicon (M1 lub nowszym) albo 64-bitowego komputera z Windowsem 10 lub 11 i bibliotekami Microsoftu wymienionymi na karcie pobierania.</p>
<h2>10. Twoje treści</h2>
<p>Ani strona, ani aplikacja nie pozwalają niczego publikować, a nic, co robisz w aplikacji, nie jest do nas wysyłane. Nie używaj SUBMOTIF do odtwarzania ani udostępniania muzyki, do której nie masz praw.</p>
<h2>11. Reklamacje i kontakt</h2>
<p>Jeśli coś nie działa tak, jak opisano, napisz do nas {{CONTACT_PL}}: co się stało, jaka wersja i jaki system. Odpowiadamy w ciągu 14 dni. Reklamacja nie wpływa na Twoje ustawowe prawa.</p>
<h2>12. Zakończenie</h2>
<p>Nie ma konta ani umowy do wypowiedzenia: możesz w każdej chwili przestać używać bety, odinstalowując ją. Możemy w każdej chwili przestać udostępniać betę, jak mówi punkt 2.</p>
<h2>13. Zmiany i prawo właściwe</h2>
<p>Zaktualizujemy te warunki, gdy zmieni się beta, licencja albo dane wydawcy, i zmienimy datę na górze. Obowiązuje wersja z tej strony. {{LAW_PL}}</p>
"""),
}

# ------------------------------------------------------------------------------------------------ privacy
PAGES["privacy"] = {
    "en": ("Privacy policy", "What this website and the SUBMOTIF app do with your data: very little, and here is exactly what.", f"""
<p class="lead">In short: this website sets no cookies, has no analytics and loads nothing from other sites. The SUBMOTIF app has no account, no telemetry and no log files, and your music and library stay on your computer. The details are below.</p>
<h2>1. Who is responsible</h2>
{{CONTROLLER_EN}}
<h2>2. This website</h2>
<p>The site is a set of static pages hosted by Vercel. When your browser requests a page or a download, Vercel&rsquo;s servers necessarily receive your IP address, the address of the page and your browser&rsquo;s details, and may keep them for a short time in their logs to deliver the site and protect it from abuse. We use this only to run the site, on the basis of our legitimate interest in providing it securely (Article 6(1)(f) GDPR). We do not add analytics, advertising or tracking, and we do not combine this data with anything else.</p>
<p><strong>Who receives it, where, and for how long.</strong> Vercel Inc. hosts the site for us and processes these logs on our behalf. It is based in the United States, so the data may be processed outside the European Economic Area; Vercel describes the safeguards it uses for such transfers in its <a href="https://vercel.com/legal/privacy-policy">privacy policy</a>. Vercel keeps request logs only for the limited period its service allows; we do not copy or keep them. Your browser has to send this data for the page to load; nothing else is asked of you, and no decisions are made about you automatically.</p>
<p>The site&rsquo;s Content-Security-Policy blocks requests to any other site, so no fonts, scripts or images are loaded from third parties.</p>
<h2 id="cookies">3. Cookies and local storage</h2>
<p>The site sets no cookies and stores nothing in your browser (no local storage, no session storage). That is why there is no cookie banner. The loop maker runs entirely in your browser and keeps nothing after you leave the page.</p>
<h2>4. The SUBMOTIF app</h2>
<ul>
<li><strong>No account, no telemetry.</strong> The app does not ask who you are, does not report usage or crashes, and writes no log files.</li>
<li><strong>Your files stay where they are.</strong> The app reads the folders you choose and keeps its analysis, sets and settings in a library folder on your computer (shown in Settings, under Data). Nothing is uploaded.</li>
<li><strong>One optional online feature.</strong> Looking up track details on MusicBrainz is off until you turn it on. When you use it, the app sends the artist and title of the track you are looking up to musicbrainz.org, run by the MetaBrainz Foundation, which also receives your IP address. Their <a href="https://metabrainz.org/privacy">privacy policy</a> applies to that request. Matches are stored on your computer and you confirm or reject them.</li>
<li><strong>Downloads.</strong> Installing the app sends nothing to us. The Windows installer may download Microsoft WebView2 from Microsoft if it is missing, under Microsoft&rsquo;s terms.</li>
</ul>
<h2>5. If you contact us</h2>
<p>If you open an issue on GitHub, GitHub processes your account data under <a href="https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement">its privacy statement</a>, and what you write is public.</p>
<h2>6. Your rights</h2>
<p>Under the GDPR you can ask for access to personal data about you, its correction or deletion, a restriction of its use or a copy in a portable format, object to its use, and complain to a data protection authority (in Poland, the President of the Personal Data Protection Office, UODO, ul. Stawki 2, 00-193 Warszawa). Because we hold no personal data beyond what the host keeps in its logs, most requests will be about those logs; contact us and we will help.</p>
<h2>7. Changes</h2>
<p>If the site or the app starts handling data differently, we will update this page before the change and change the date at the top.</p>
"""),
    "pl": ("Polityka prywatności", "Co ta strona i aplikacja SUBMOTIF robią z Twoimi danymi: bardzo niewiele, a oto dokładnie co.", f"""
<p class="lead">W skrócie: ta strona nie ustawia ciasteczek, nie ma analityki i nie ładuje niczego z innych witryn. Aplikacja SUBMOTIF nie ma konta, telemetrii ani plików logów, a Twoja muzyka i biblioteka zostają na Twoim komputerze. Szczegóły poniżej.</p>
<h2>1. Kto odpowiada</h2>
{{CONTROLLER_PL}}
<h2>2. Ta strona</h2>
<p>Strona to zestaw statycznych plików hostowanych przez Vercel. Gdy przeglądarka pobiera stronę albo plik, serwery Vercel siłą rzeczy otrzymują Twój adres IP, adres strony i dane przeglądarki i mogą je krótko przechowywać w logach, żeby dostarczyć stronę i chronić ją przed nadużyciami. Używamy tego wyłącznie do działania strony, na podstawie naszego prawnie uzasadnionego interesu w jej bezpiecznym udostępnianiu (art. 6 ust. 1 lit. f RODO). Nie dodajemy analityki, reklam ani śledzenia i nie łączymy tych danych z niczym innym.</p>
<p><strong>Kto otrzymuje dane, gdzie i jak długo.</strong> Vercel Inc. hostuje stronę w naszym imieniu i przetwarza te logi na nasze zlecenie. Ma siedzibę w Stanach Zjednoczonych, więc dane mogą być przetwarzane poza Europejskim Obszarem Gospodarczym; zabezpieczenia stosowane przy takim przekazywaniu Vercel opisuje w swojej <a href="https://vercel.com/legal/privacy-policy">polityce prywatności</a>. Vercel przechowuje logi żądań tylko przez ograniczony czas, na jaki pozwala jego usługa; my ich nie kopiujemy ani nie przechowujemy. Przeglądarka musi wysłać te dane, żeby strona się wczytała; nie prosimy o nic więcej i nie podejmujemy wobec Ciebie żadnych zautomatyzowanych decyzji.</p>
<p>Polityka Content-Security-Policy strony blokuje żądania do innych witryn, więc żadne czcionki, skrypty ani obrazy nie są ładowane od stron trzecich.</p>
<h2 id="cookies">3. Ciasteczka i pamięć przeglądarki</h2>
<p>Strona nie ustawia ciasteczek i niczego nie zapisuje w przeglądarce (ani local storage, ani session storage). Dlatego nie ma banera o ciasteczkach. Narzędzie do pętli działa w całości w przeglądarce i nic nie zostaje po zamknięciu strony.</p>
<h2>4. Aplikacja SUBMOTIF</h2>
<ul>
<li><strong>Bez konta, bez telemetrii.</strong> Aplikacja nie pyta, kim jesteś, nie raportuje użycia ani awarii i nie zapisuje plików logów.</li>
<li><strong>Pliki zostają tam, gdzie są.</strong> Aplikacja czyta wybrane przez Ciebie foldery i trzyma analizy, sety i ustawienia w folderze biblioteki na Twoim komputerze (widocznym w Ustawieniach, w sekcji Data). Nic nie jest wysyłane.</li>
<li><strong>Jedna opcjonalna funkcja online.</strong> Wyszukiwanie danych utworu w MusicBrainz jest wyłączone, dopóki go nie włączysz. Gdy go używasz, aplikacja wysyła artystę i tytuł wyszukiwanego utworu do musicbrainz.org, prowadzonego przez MetaBrainz Foundation, która otrzymuje też Twój adres IP. Do tego żądania stosuje się ich <a href="https://metabrainz.org/privacy">polityka prywatności</a>. Dopasowania są zapisywane na Twoim komputerze, a Ty je potwierdzasz albo odrzucasz.</li>
<li><strong>Pobieranie.</strong> Instalacja aplikacji nic do nas nie wysyła. Instalator dla Windowsa może pobrać Microsoft WebView2 od Microsoftu, jeśli go brakuje, na warunkach Microsoftu.</li>
</ul>
<h2>5. Jeśli się z nami kontaktujesz</h2>
<p>Jeśli zakładasz zgłoszenie na GitHubie, GitHub przetwarza dane Twojego konta zgodnie ze <a href="https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement">swoim oświadczeniem o prywatności</a>, a to, co napiszesz, jest publiczne.</p>
<h2>6. Twoje prawa</h2>
<p>Zgodnie z RODO możesz zażądać dostępu do swoich danych osobowych, ich sprostowania albo usunięcia, ograniczenia przetwarzania lub ich kopii w przenośnym formacie, sprzeciwić się ich przetwarzaniu i złożyć skargę do organu ochrony danych (w Polsce do Prezesa Urzędu Ochrony Danych Osobowych, ul. Stawki 2, 00-193 Warszawa). Ponieważ nie przechowujemy danych osobowych poza tym, co host trzyma w logach, większość żądań będzie dotyczyć tych logów; napisz do nas, a pomożemy.</p>
<h2>7. Zmiany</h2>
<p>Jeśli strona albo aplikacja zaczną inaczej traktować dane, zaktualizujemy tę stronę przed zmianą i zmienimy datę na górze.</p>
"""),
}

# ------------------------------------------------------------------------------------------------ security
PAGES["security"] = {
    "en": ("Security", "How to report a security problem in SUBMOTIF and how to check that a download is genuine.", f"""
<p class="lead">If you find a security problem in SUBMOTIF or this site, please tell us privately first, so it can be fixed before it is public.</p>
<h2>1. Reporting a vulnerability</h2>
<p>Use <strong>Report a vulnerability</strong> on the <a href="{REPO}/security">repository&rsquo;s Security tab</a> on GitHub if it is offered there. If it is not, open a <a href="{REPO}/issues">GitHub issue</a> that says only that you have a security report, without any details, and we will arrange a private way to receive it. Please include the version, your operating system and the steps to reproduce.</p>
<p>We will acknowledge a report, keep you informed and credit you if you wish. Please do not test against other people&rsquo;s computers or data.</p>
<h2>2. Checking a download</h2>
<p>The beta packages are not yet signed by Apple or Microsoft, so your system warns before opening them. To make sure a file is the one we published, compare its SHA-256 checksum with the one on the <a href="index.html#download">download card</a>; the card also shows the command to compute it. Only download SUBMOTIF from this site or from GitHub.</p>
<h2>3. How SUBMOTIF limits risk</h2>
<ul>
<li>The app works offline. Its only network code is the optional MusicBrainz lookup, which is off until you turn it on.</li>
<li>Audio files, project files and other input are checked before use; corrupt, oversized and tampered files are refused without crashing (see <a href="index.html#status">Where it stands</a>).</li>
<li>The interface cannot run shell commands, and secrets, if any are ever needed, go to your system&rsquo;s keychain, never into logs.</li>
<li>This site loads nothing from other sites, uses no cookies and has a strict Content-Security-Policy.</li>
</ul>
"""),
    "pl": ("Bezpieczeństwo", "Jak zgłosić problem z bezpieczeństwem w SUBMOTIF i jak sprawdzić, że pobrany plik jest oryginalny.", f"""
<p class="lead">Jeśli znajdziesz problem z bezpieczeństwem w SUBMOTIF albo na tej stronie, najpierw powiedz nam o nim prywatnie, żeby można go było naprawić, zanim stanie się publiczny.</p>
<h2>1. Zgłaszanie podatności</h2>
<p>Użyj opcji <strong>Report a vulnerability</strong> w <a href="{REPO}/security">zakładce Security repozytorium</a> na GitHubie, jeśli jest tam dostępna. Jeśli nie, załóż <a href="{REPO}/issues">zgłoszenie na GitHubie</a>, w którym napiszesz tylko, że masz zgłoszenie dotyczące bezpieczeństwa, bez szczegółów, a ustalimy prywatny sposób przekazania. Podaj wersję, system operacyjny i kroki, które odtwarzają problem.</p>
<p>Potwierdzimy zgłoszenie, będziemy Cię informować i, jeśli chcesz, wymienimy Cię z imienia. Nie testuj na cudzych komputerach ani danych.</p>
<h2>2. Sprawdzanie pobranego pliku</h2>
<p>Pakiety bety nie są jeszcze podpisane przez Apple ani Microsoft, więc system ostrzega przed ich otwarciem. Żeby upewnić się, że plik jest tym, który opublikowaliśmy, porównaj jego sumę kontrolną SHA-256 z tą na <a href="index.html#download">karcie pobierania</a>; karta pokazuje też polecenie, które ją oblicza. Pobieraj SUBMOTIF tylko z tej strony albo z GitHuba.</p>
<h2>3. Jak SUBMOTIF ogranicza ryzyko</h2>
<ul>
<li>Aplikacja działa offline. Jej jedyny kod sieciowy to opcjonalne wyszukiwanie w MusicBrainz, wyłączone, dopóki go nie włączysz.</li>
<li>Pliki audio, pliki projektów i inne dane wejściowe są sprawdzane przed użyciem; uszkodzone, za duże i zmodyfikowane pliki są odrzucane bez awarii (zobacz <a href="index.html#status">Stan prac</a>).</li>
<li>Interfejs nie może uruchamiać poleceń powłoki, a sekrety, jeśli kiedykolwiek będą potrzebne, trafiają do pęku kluczy systemu, nigdy do logów.</li>
<li>Ta strona nie ładuje niczego z innych witryn, nie używa ciasteczek i ma ścisłą politykę Content-Security-Policy.</li>
</ul>
"""),
}


# ------------------------------------------------------------------------------------------------ licences (from the SBOM)
def licences(loc):
    d = json.loads((ROOT / "SBOM" / "sbom.json").read_text(encoding="utf-8"))
    rows = []
    for c in d["components"]:
        lic = " ".join(x.get("expression") or x.get("license", {}).get("id", "") for x in c.get("licenses", [])) or "?"
        props = {p["name"]: p["value"] for p in c.get("properties", [])}
        eco = (c.get("purl") or "pkg:other/").split(":")[1].split("/")[0]
        rows.append((c["name"].lower(), c["name"], c.get("version", ""), lic, eco, props.get("submotif:policy", "")))
    rows.sort()
    counts = Counter(r[3] for r in rows).most_common()
    review = [r for r in rows if r[5] == "review"]
    en = loc == "en"
    head = ("Open-source licences" if en else "Licencje open source",
            "The open-source components shipped in the SUBMOTIF beta and their licences." if en else "Komponenty open source dostarczane w becie SUBMOTIF i ich licencje.")
    intro = (f'<p class="lead">The SUBMOTIF beta is built with {len(rows)} open-source components. Each one stays under its own licence. The list below is generated from the software bill of materials (<code>SBOM/sbom.json</code>, written by <code>tools/sbom.py</code>); the full licence texts with their copyright lines are in <a href="{REPO}/blob/HEAD/SBOM/THIRD_PARTY_NOTICES.txt">THIRD_PARTY_NOTICES.txt</a>.</p>'
             if en else
             f'<p class="lead">Beta SUBMOTIF jest zbudowana z {len(rows)} komponentów open source. Każdy z nich pozostaje na własnej licencji. Poniższa lista jest generowana z wykazu oprogramowania (<code>SBOM/sbom.json</code>, tworzonego przez <code>tools/sbom.py</code>); pełne teksty licencji z informacjami o prawach autorskich są w pliku <a href="{REPO}/blob/HEAD/SBOM/THIRD_PARTY_NOTICES.txt">THIRD_PARTY_NOTICES.txt</a>.</p>')
    summ = "".join(f"<li><b>{html.escape(k)}</b><span>{n}</span></li>" for k, n in counts[:12])
    rev = ""
    if review:
        rev = ((f'<p class="gap">{len(review)} components use the MPL-2.0, a file-level copyleft licence that allows use in closed software. They are listed for a lawyer&rsquo;s review before a commercial release: '
                if en else f'<p class="gap">{len(review)} komponentów używa MPL-2.0, licencji copyleft na poziomie plików, która pozwala na użycie w zamkniętym oprogramowaniu. Są oznaczone do sprawdzenia przez prawnika przed wydaniem komercyjnym: ')
               + ", ".join(html.escape(r[1]) for r in review) + ".</p>")
    th = ("Component", "Version", "Licence", "Source") if en else ("Komponent", "Wersja", "Licencja", "Źródło")
    table = ('<div class="tbl"><table><thead><tr>' + "".join(f"<th>{x}</th>" for x in th) + "</tr></thead><tbody>"
             + "".join(f"<tr><td>{html.escape(r[1])}</td><td>{html.escape(r[2])}</td><td>{html.escape(r[3])}</td><td>{html.escape(r[4])}</td></tr>" for r in rows)
             + "</tbody></table></div>")
    body = intro + f'<h2>{"Licences at a glance" if en else "Licencje w skrócie"}</h2><ul class="lic">{summ}</ul>' + rev + f'<h2>{"All components" if en else "Wszystkie komponenty"}</h2>' + table
    return head[0], head[1], body


def operator_bits():
    o, issues = OPERATOR, f'<a href="{REPO}/issues">GitHub issues</a>'
    issues_pl = f'<a href="{REPO}/issues">zgłoszenia na GitHubie</a>'
    if all(o.values()):
        mail = f'<a href="mailto:{o["email"]}">{o["email"]}</a>'
        who = f'{html.escape(o["name"])}, {html.escape(o["address"])}'
        return {
            "NOTICE_EN": f'<p>SUBMOTIF is published by <strong>{who}</strong>. E-mail: {mail}. Bug reports can also go to {issues}.</p>',
            "NOTICE_PL": f'<p>SUBMOTIF publikuje <strong>{who}</strong>. E-mail: {mail}. Błędy można też zgłaszać przez {issues_pl}.</p>',
            "CONTACT_EN": f"by e-mail at {mail}", "CONTACT_PL": f"e-mailem na adres {mail}",
            "CONTROLLER_EN": f'<p>The controller of personal data for this site and the app is <strong>{who}</strong>, e-mail {mail}.</p>',
            "CONTROLLER_PL": f'<p>Administratorem danych osobowych dla tej strony i aplikacji jest <strong>{who}</strong>, e-mail {mail}.</p>',
        }
    return {
        "NOTICE_EN": f'<p class="gap"><strong>Still to come:</strong> the name, postal address and e-mail of the person or company responsible for SUBMOTIF will be published here before any public or commercial release. Until then, contact us through {issues}.</p>',
        "NOTICE_PL": f'<p class="gap"><strong>Jeszcze do uzupełnienia:</strong> imię i nazwisko lub nazwa, adres i e-mail osoby albo firmy odpowiedzialnej za SUBMOTIF zostaną opublikowane tutaj przed publicznym lub komercyjnym wydaniem. Do tego czasu kontaktuj się przez {issues_pl}.</p>',
        "CONTACT_EN": f"through {issues}", "CONTACT_PL": f"przez {issues_pl}",
        "CONTROLLER_EN": f'<p class="gap">The developers of SUBMOTIF are responsible for this site and the app. Our name, postal address and e-mail will be published here and in the <a href="terms.html#notice">legal notice</a> before any public or commercial release; until then, reach us through {issues} (do not post personal details there, as issues are public).</p>',
        "CONTROLLER_PL": f'<p class="gap">Za tę stronę i aplikację odpowiadają twórcy SUBMOTIF. Nasze dane, adres i e-mail zostaną opublikowane tutaj i w <a href="terms.html#notice">nocie prawnej</a> przed publicznym lub komercyjnym wydaniem; do tego czasu pisz przez {issues_pl} (nie podawaj tam danych osobowych, bo zgłoszenia są publiczne).</p>',
    }


def page(name, loc, title, desc, body):
    for k, v in {**operator_bits(), "LAW_EN": html.escape(LAW_EN), "LAW_PL": html.escape(LAW_PL)}.items():
        body = body.replace("{" + k + "}", v)
    t = T[loc]
    pre = "" if loc == "en" else "../"
    other = f"pl/{name}.html" if loc == "en" else f"../{name}.html"
    en_href, pl_href = (f"{name}.html", f"pl/{name}.html") if loc == "en" else (f"../{name}.html", f"{name}.html")
    page_cur, lang_cur = ' aria-current="page"', ' aria-current="true"'
    nav = "".join(f'<a href="{k}.html"{page_cur if k == name else ""}>{v}</a>' for k, v in t["nav"].items())
    lang = (f'<nav class="lang" aria-label="{t["lang"][0]}"><a href="{en_href}" lang="en" hreflang="en"{lang_cur if loc == "en" else ""}>EN</a>'
            f'<a href="{pl_href}" lang="pl" hreflang="pl"{lang_cur if loc == "pl" else ""}>PL</a></nav>')
    return f"""<!DOCTYPE html>
<html lang="{loc}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data:; style-src 'self'; base-uri 'none'; form-action 'none'">
<title>{html.escape(title)} · SUBMOTIF</title>
<meta name="description" content="{html.escape(desc)}">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#101110">
<link rel="alternate" hreflang="{"pl" if loc == "en" else "en"}" href="{other}">
<link rel="icon" type="image/svg+xml" href="{pre}assets/logo.svg">
<link rel="stylesheet" href="{pre}style.css">
<link rel="stylesheet" href="{pre}legal.css">
</head>
<body class="legal">
<a class="skip" href="#main">{t["skip"]}</a>
<header class="top">
  <div class="wrap bar">
    <a class="brand" href="index.html"><img class="brand-logo" src="{pre}assets/logo.svg" alt="" width="28" height="28">SUBMOTIF</a>
    <nav class="nav" aria-label="{t["navl"]}">{nav}</nav>
    {lang}
  </div>
</header>
<main id="main" class="wrap doc">
<p class="kicker">{t["legal"]}</p>
<h1>{html.escape(title)}</h1>
<p class="meta">{t["updated"]} {UPDATED[loc]} · {t["draft"]}</p>
{body.strip()}
</main>
<footer class="doc-foot"><div class="wrap"><a href="index.html">&larr; {t["back"]}</a><span>{t["copy"]}</span></div></footer>
</body>
</html>
"""


def main():
    check = "--check" in sys.argv[1:]
    stale = []
    for name in ["terms", "privacy", "security", "licences"]:
        for loc in ("en", "pl"):
            title, desc, body = licences(loc) if name == "licences" else PAGES[name][loc]
            out = (SITE if loc == "en" else SITE / "pl") / f"{name}.html"
            txt = page(name, loc, title, desc, body)
            if check:
                if not out.exists() or out.read_text(encoding="utf-8") != txt:
                    stale.append(str(out.relative_to(ROOT)))
            else:
                out.write_text(txt, encoding="utf-8")
                print("wrote", out.relative_to(ROOT))
    if check:
        if stale:
            print("CHECK FAILED: legal pages out of date (run tools/landing_legal.py):", ", ".join(stale))
            sys.exit(1)
        print("legal pages are up to date (terms, privacy, security, licences; en and pl)")


main()
