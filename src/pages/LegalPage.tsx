// Impressum, Datenschutzerklärung und Nutzungsbedingungen.
// MUSTERTEXTE mit deutlich markierten Platzhaltern (gelb). Vor der
// Veröffentlichung ausfüllen und rechtlich prüfen lassen – siehe DEPLOYMENT.md.

import type { ReactNode } from 'react';
import { oauthProviders } from '../backend/config';
import { BRAND } from '../branding/brand';
import { BrandLogo } from '../components/Brand';
import { navigate, routes } from '../router';

type LegalKey = 'impressum' | 'datenschutz' | 'nutzungsbedingungen';

/** Platzhalter, der vor dem Livegang ersetzt werden muss. */
function Ph({ children }: { children: ReactNode }) {
  return (
    <mark className="placeholder" title="Platzhalter – vor Veröffentlichung ersetzen">
      [{children}]
    </mark>
  );
}

function Contact() {
  return BRAND.contact.email ? <a href={`mailto:${BRAND.contact.email}`}>{BRAND.contact.email}</a> : <Ph>Kontakt-E-Mail-Adresse</Ph>;
}

function Impressum() {
  return (
    <>
      <h2>Angaben gemäß § 5 DDG</h2>
      <p>
        <Ph>Vor- und Nachname bzw. Name der Organisation</Ph>
        <br />
        {BRAND.studio}
        <br />
        <Ph>Straße und Hausnummer</Ph>
        <br />
        <Ph>PLZ und Ort</Ph>
      </p>
      <h2>Kontakt</h2>
      <p>
        E-Mail: <Contact />
        <br />
        Telefon (optional): <Ph>Telefonnummer</Ph>
      </p>
      <h2>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</h2>
      <p>
        <Ph>Name, Anschrift wie oben</Ph>
      </p>
      <h2>Umsatzsteuer</h2>
      <p>
        <Ph>Umsatzsteuer-Identifikationsnummer, falls vorhanden – sonst Abschnitt entfernen</Ph>
      </p>
      <h2>Haftung für Inhalte und Links</h2>
      <p>
        Wir erstellen die Inhalte dieser Anwendung mit Sorgfalt, übernehmen aber keine Gewähr für Richtigkeit, Vollständigkeit und Aktualität. Für Inhalte externer Links sind ausschließlich deren Betreiber
        verantwortlich. Bei Bekanntwerden von Rechtsverletzungen entfernen wir entsprechende Inhalte umgehend.
      </p>
      <h2>Schriften und Marken</h2>
      <p>
        Die enthaltenen Handschriften stehen unter freien Lizenzen (überwiegend SIL Open Font License); Lizenztexte und Urheber stehen in der Handschriftenbibliothek bei jeder Schrift unter „i“. Goodnotes ist eine
        Marke der Goodnotes Limited. {BRAND.product} ist ein unabhängiges Projekt und steht in keiner Verbindung zu Goodnotes oder Apple.
      </p>
    </>
  );
}

function Datenschutz() {
  return (
    <>
      <p className="lead">
        Kurz gesagt: {BRAND.product} funktioniert ohne Konto vollständig auf deinem Gerät. Wir verwenden keine Werbe- oder Analyse-Tracker. Daten verarbeiten wir nur, wenn du freiwillig ein Konto anlegst,
        Fehlerberichte einschaltest oder uns eine Rückmeldung schickst.
      </p>
      <h2>1. Verantwortlicher</h2>
      <p>
        <Ph>Name und Anschrift des Verantwortlichen</Ph>, E-Mail: <Contact />
      </p>

      <h2>2. Aufruf der Website (Hosting)</h2>
      <p>
        Die App wird von <Ph>Hosting-Anbieter, Sitz/Land</Ph> ausgeliefert. Beim Aufruf verarbeitet der Server technisch notwendige Daten (IP-Adresse, Zeitpunkt, aufgerufene Datei, Browserkennung) in
        Protokolldateien, um die Auslieferung und Sicherheit zu gewährleisten. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Die Protokolle werden nach <Ph>Speicherdauer, z. B. 7 Tagen</Ph> gelöscht.
        Schriftarten werden von unserem eigenen Server geladen – es besteht keine Verbindung zu Google Fonts oder anderen Schriftdiensten.
      </p>

      <h2>3. Speicherung auf deinem Gerät</h2>
      <p>
        Dokumente, Ordner, Einstellungen, Favoriten und eigene Handschriften speichert {BRAND.product} im Speicher deines Browsers (IndexedDB und localStorage). Diese Daten verlassen dein Gerät ohne Konto
        nicht. Die Speicherung ist für die von dir gewünschte Funktion unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG). Du kannst sie jederzeit unter <em>Einstellungen → Lokale Daten löschen</em> entfernen
        oder vorher exportieren. Für die Offline-Nutzung legt die App zusätzlich Programmdateien und Schriften im Browser-Cache ab.
      </p>

      <h2>4. Konto und Synchronisierung (freiwillig)</h2>
      <p>
        Wenn du ein Konto anlegst, verarbeiten wir: E-Mail-Adresse, Passwort (nur als sicherer Hash), optionalen Anzeigenamen, optionales Profilbild, Zeitpunkte von Registrierung und Anmeldung sowie die
        Inhalte, die du synchronisierst (Dokumente mit bis zu 50 älteren Fassungen, Ordner, Einstellungen, Favoriten, eigene Handschriften). Zweck ist die Bereitstellung deines Kontos und der
        Synchronisierung zwischen deinen Geräten (Art. 6 Abs. 1 lit. b DSGVO).
      </p>
      <p>
        Wir nutzen dafür Supabase (Supabase Inc.) als Auftragsverarbeiter mit Serverstandort Irland (EU, Rechenzentrumsregion eu-west-1). Mit dem Anbieter besteht ein Vertrag zur Auftragsverarbeitung.{' '}
        <Ph>Angaben zu Drittlandübermittlungen und Garantien prüfen, z. B. EU-Standardvertragsklauseln</Ph>. Bestätigungs- und Passwort-E-Mails werden über ein E-Mail-Konto bei Google (Gmail) versendet; dabei verarbeitet Google deine E-Mail-Adresse und den Inhalt der jeweiligen E-Mail.
      </p>
      {(oauthProviders.google || oauthProviders.apple) && (
        <p>
          Wenn du dich mit {[oauthProviders.google && 'Google', oauthProviders.apple && 'Apple'].filter(Boolean).join(' oder ')} anmeldest, erhalten wir von diesem Anbieter deine E-Mail-Adresse und eine
          Kennung deines dortigen Kontos; dein Passwort dort sehen wir nicht. Für die Verarbeitung beim jeweiligen Anbieter gelten dessen Datenschutzbestimmungen. <Ph>Angaben zu Google/Apple als Anmeldedienst rechtlich prüfen</Ph>
        </p>
      )}
      <p>
        Die Verbindung zur App und zum Server ist verschlüsselt (HTTPS/TLS). Zugriffsregeln in der Datenbank sorgen dafür, dass jedes Konto nur die eigenen Dokumente, Handschriften, Einstellungen und das eigene
        Profilbild lesen kann. Die Verwaltungsansicht der App zeigt Administratoren nur zusammengefasste Zahlen (z. B. Anzahl der Konten), keine Inhalte. Die Inhalte sind <strong>nicht</strong>{' '}
        Ende-zu-Ende-verschlüsselt: Über die Datenbankverwaltung des Anbieters hat der Betreiber technisch Zugriff auf die gespeicherten Daten. Zur Verschlüsselung der gespeicherten Daten beim Anbieter:{' '}
        <Ph>aktuelle Angabe des Anbieters prüfen und eintragen</Ph>.
      </p>
      <p>
        Wenn du dein Konto löschst, werden dein Konto, alle zugehörigen Inhalte und dein Profilbild sofort gelöscht. Sicherungskopien des Anbieters werden nach <Ph>Frist laut Anbieter</Ph> überschrieben.
      </p>
      <p>
        „Angemeldet bleiben“ speichert den Anmeldeschlüssel im Browser-Speicher; ist es ausgeschaltet, gilt die Anmeldung nur, bis du den Browser schließt. Beim Abmelden werden die Kopien deiner Kontodaten von
        diesem Gerät entfernt.
      </p>

      <h2>5. Eigene Handschrift</h2>
      <p>
        Selbst geschriebene oder eingescannte Handschriften werden ausschließlich verwendet, um deinen Text in dieser Handschrift darzustellen. Sie werden nicht ausgewertet, nicht zur Identifizierung genutzt
        und nicht weitergegeben. Lade nur deine eigene Handschrift hoch oder die einer Person, die zugestimmt hat – und niemals Unterschriften.
      </p>

      <h2>6. Fehlerberichte (nur wenn eingeschaltet)</h2>
      <p>
        Wenn du in den Einstellungen „Technische Fehlerberichte senden“ aktivierst und angemeldet bist, übermittelt die App bei einem Programmfehler die Fehlermeldung, technische Details (Stacktrace),
        App-Version, Browserkennung und den Namen der geöffneten Ansicht – niemals Dokumentinhalte. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die du jederzeit durch Ausschalten
        widerrufen kannst. Fehlerberichte werden nach spätestens <Ph>Frist, z. B. 30 Tagen</Ph> gelöscht.
      </p>

      <h2>7. Rückmeldungen</h2>
      <p>Nachrichten, die du über „Rückmeldung“ sendest, speichern wir zur Bearbeitung. Wird dein Konto gelöscht, bleibt die Nachricht ohne Bezug zu deinem Konto erhalten.</p>

      <h2>8. Kinder und Jugendliche</h2>
      <p>
        Ohne Konto werden keine personenbezogenen Daten an uns übertragen. Ein Konto dürfen Personen ab 16 Jahren selbst anlegen; jüngere Nutzerinnen und Nutzer brauchen die Zustimmung ihrer Eltern bzw.
        Erziehungsberechtigten (Art. 8 DSGVO). Wir fragen bewusst kein Geburtsdatum, keine Schule und keinen Klarnamen ab.
      </p>

      <h2>9. Keine Cookies zu Werbe- oder Analysezwecken</h2>
      <p>{BRAND.product} setzt keine Tracking-Cookies, keine Analyse-Werkzeuge und keine Werbung ein. Für die Anmeldung wird ein Sitzungsschlüssel im Browser-Speicher abgelegt (siehe Abschnitt 4).</p>

      <h2>10. Deine Rechte</h2>
      <p>
        Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch (Art. 15–21 DSGVO) sowie auf Widerruf erteilter Einwilligungen. Viele
        Rechte kannst du direkt in der App ausüben: <em>Konto → Daten exportieren</em> und <em>Konto löschen</em>. Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren, z. B.{' '}
        <Ph>zuständige Aufsichtsbehörde</Ph>.
      </p>
      <p className="hint">
        Stand: <Ph>Datum</Ph>
      </p>
    </>
  );
}

function Nutzungsbedingungen() {
  return (
    <>
      <h2>1. Worum es geht</h2>
      <p>
        {BRAND.product} wandelt getippten Text in eine handschriftlich wirkende Darstellung um – zum Lernen, für Notizen, Arbeitsblätter und Entwürfe. Anbieter ist {BRAND.studio} (siehe Impressum). Die Nutzung
        ist <Ph>kostenlos / Preismodell</Ph>.
      </p>
      <h2>2. Faire Nutzung</h2>
      <ul>
        <li>Erzeuge keine Unterschriften und keine Dokumente, mit denen du andere täuschen willst (z. B. gefälschte Atteste, Entschuldigungen oder Verträge).</li>
        <li>Verwende nur deine eigene Handschrift oder die einer Person, die ausdrücklich zugestimmt hat.</li>
        <li>Halte dich an die Regeln deiner Schule oder Hochschule. Ob du mit {BRAND.product} erstellte Blätter abgeben darfst, entscheidet die jeweilige Lehrkraft.</li>
        <li>Lade keine rechtswidrigen Inhalte hoch und greife nicht auf fremde Konten oder die Infrastruktur zu.</li>
      </ul>
      <h2>3. Deine Inhalte</h2>
      <p>
        Deine Texte und Handschriften gehören dir. Wir verwenden sie nur, um die App für dich bereitzustellen und – mit Konto – zu synchronisieren. Du kannst sie jederzeit exportieren und löschen.
      </p>
      <h2>4. Konto</h2>
      <p>
        Halte dein Passwort geheim. Du kannst dein Konto jederzeit in der App löschen. Bei groben Verstößen gegen diese Bedingungen können wir ein Konto sperren; vorher informieren wir dich, soweit möglich.
      </p>
      <h2>5. Verfügbarkeit und Haftung</h2>
      <p>
        Wir bemühen uns um einen zuverlässigen Betrieb, können aber keine ständige Verfügbarkeit zusagen. Sichere wichtige Dokumente zusätzlich (Export). Wir haften unbeschränkt bei Vorsatz und grober
        Fahrlässigkeit sowie nach dem Produkthaftungsgesetz; im Übrigen nur bei Verletzung wesentlicher Pflichten und begrenzt auf den vorhersehbaren Schaden. <Ph>Haftungsregelung rechtlich prüfen</Ph>
      </p>
      <h2>6. Schriften</h2>
      <p>Die mitgelieferten Schriften stehen unter freien Lizenzen ihrer Urheber. Für selbst importierte Schriftdateien bist du verantwortlich, dass du sie verwenden darfst.</p>
      <h2>7. Änderungen</h2>
      <p>Wenn wir diese Bedingungen ändern, weisen wir in der App darauf hin. Es gilt deutsches Recht.</p>
      <p className="hint">
        Stand: <Ph>Datum</Ph>
      </p>
    </>
  );
}

const PAGES: Record<LegalKey, { title: string; body: () => ReactNode }> = {
  impressum: { title: 'Impressum', body: Impressum },
  datenschutz: { title: 'Datenschutzerklärung', body: Datenschutz },
  nutzungsbedingungen: { title: 'Nutzungsbedingungen', body: Nutzungsbedingungen },
};

export function LegalPage({ page }: { page: LegalKey }) {
  const p = PAGES[page];
  const Body = p.body;
  return (
    <div className="simple-page">
      <header className="simple-top">
        <button type="button" className="btn btn-ghost" onClick={() => (history.length > 1 ? history.back() : navigate(routes.landing()))}>
          ‹ Zurück
        </button>
        <BrandLogo size={26} />
      </header>
      <main className="simple-main legal">
        <h1>{p.title}</h1>
        <p className="legal-note" role="note">
          Mustertext: Gelb markierte Stellen sind Platzhalter und müssen vor der Veröffentlichung ausgefüllt werden. Bitte rechtlich prüfen lassen.
        </p>
        <Body />
        <nav className="legal-nav" aria-label="Rechtliches">
          {(Object.keys(PAGES) as LegalKey[])
            .filter((k) => k !== page)
            .map((k) => (
              <a key={k} href={`#/${routes.legal(k)}`}>
                {PAGES[k].title}
              </a>
            ))}
        </nav>
      </main>
    </div>
  );
}
