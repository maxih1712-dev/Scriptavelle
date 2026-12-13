// Zentrale Markenkonfiguration. Alle Namen, Slogans und Farben kommen von hier,
// damit Produkt und Studio an einer Stelle angepasst werden können
// (auch für weitere MHL-Interactive-Produkte).

export const BRAND = {
  product: 'Scriptavelle',
  studio: 'MHL Interactive',
  /** Dachmarke (laut Markenblatt nur im Absenderbereich, ohne eigenes Logo, solange das Original fehlt). */
  umbrella: 'MINT-Cochem',
  /** Verbindlicher Markenhinweis für Footer und „Über Scriptavelle“. */
  attribution: 'MHL Interactive · Part of MINT-Cochem',
  /** Kampagnenzeile 2.1 – höchstens einmal in der Ankündigung verwenden. */
  campaign: 'Make it yours.',
  /** Maßgeblicher Produktclaim. */
  claim: 'Your words. Your style.',
  /** Kurzbeschreibung (Meta-Tags, Manifest) */
  description: 'Verwandelt getippten Text – auch Mathe – in natürlich wirkende Handschrift auf echtem Papier. In Goodnotes radierbar, als PDF zum Drucken und Teilen.',
  colors: {
    ink: '#1f2d78',
    inkDark: '#141a3a',
    inkSoft: '#e9ecf8',
    paper: '#f7f4ee',
    paperDeep: '#efeae0',
    seal: '#c2414b',
  },
  /**
   * Kontaktangaben für Fußzeile, Impressum und Datenschutz. Mit
   * VITE_CONTACT_EMAIL überschreibbar.
   */
  contact: {
    email: import.meta.env.VITE_CONTACT_EMAIL || 'scriptavelle.app@gmail.com',
  },
} as const;
