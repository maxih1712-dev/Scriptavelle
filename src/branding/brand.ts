// Zentrale Markenkonfiguration. Alle Namen, Slogans und Farben kommen von hier,
// damit Produkt und Studio an einer Stelle angepasst werden können
// (auch für weitere MHL-Interactive-Produkte).

export const BRAND = {
  product: 'Scriptavelle',
  studio: 'MHL Interactive',
  slogan: 'Make it yours.',
  claim: 'Your words. Your style.',
  /** Kurzbeschreibung (Meta-Tags, Manifest) */
  description: 'Verwandelt getippten Text – auch Mathe – in natürlich wirkende Handschrift auf echtem Papier. Als PDF für Goodnotes, zum Drucken und Teilen.',
  colors: {
    ink: '#1f2d78',
    inkDark: '#141a3a',
    inkSoft: '#e9ecf8',
    paper: '#f7f4ee',
    paperDeep: '#efeae0',
    seal: '#c2414b',
  },
  /**
   * Kontaktangaben für Impressum/Datenschutz. Bewusst leer: MHL Interactive
   * muss sie vor der Veröffentlichung selbst eintragen (siehe DEPLOYMENT.md).
   */
  contact: {
    email: import.meta.env.VITE_CONTACT_EMAIL ?? '',
  },
} as const;
