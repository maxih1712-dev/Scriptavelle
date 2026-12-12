// Zentrale Inhaltsdaten der Gruppenwebsite.
//
// Navigation, Markenübersicht („Aufbau“) und Footer werden aus `brands`
// erzeugt. Eine weitere Marke entsteht, indem hier ein Eintrag ergänzt wird:
// Ohne eigenes `layout` erhält sie automatisch einen schlichten Abschnitt
// (Titel, Text, optional Bild aus photos.json und Link).
//
// Grundsatz: nur bestätigte Angaben. Offene Punkte stehen als `pending`
// (werden auf der Seite als „wird ergänzt“ ausgewiesen) oder in der README.

export interface Fact {
  label: string;
  value?: string; // fehlt der Wert, zeigt die Seite „wird ergänzt, sobald bestätigt“
}

export interface Project {
  id: string;
  name: string;
  title: string;
  status: string;
  /** 'active' = sparsamer Glut-Akzent (ausgewählter Projekthinweis) */
  tone?: 'active' | 'neutral';
  url?: string;
  linkLabel?: string;
  facts?: Fact[];
}

export interface Brand {
  id: string; // zugleich Anker des Abschnitts
  name: string; // exakte Schreibweise
  navLabel: string;
  task: string; // ein Satz: was die Marke tut
  logo?: { src: string; alt: string; width: number; height: number };
  layout?: 'foundation' | 'interactive';
  projects: Project[];
  /** nur für das generische Layout */
  paragraphs?: string[];
  photo?: string;
}

export const group = {
  name: 'MINT-Cochem Gruppe',
  place: 'Cochem an der Mosel',
  title: 'MINT-Cochem Gruppe',
  description:
    'Die MINT-Cochem Gruppe forscht und entwickelt in Cochem an der Mosel. Unter ihrem Dach: MHL-Foundation Inc. und MHL-Interactive.',
  /** großer Satz direkt unter dem Titelbild */
  statement: 'Wir bauen Instrumente für die Atmosphäre und Software für die Schrift.',
  intro:
    'Die MINT-Cochem Gruppe forscht und entwickelt in Cochem an der Mosel. Wir sprechen wenig über unsere Arbeit, und erst dann, wenn sie trägt.',
  /** Grundsätze im Abschnitt „Die Gruppe“ */
  principles: [
    {
      title: 'Stille',
      text: 'Wir kündigen nichts an. Was auf dieser Seite steht, existiert oder ist in Arbeit. Alles andere bleibt im Haus, bis es belastbar ist.',
    },
    {
      title: 'Präzision',
      text: 'Ein Ballon, der die Wetterschicht hinter sich lassen soll, und eine Handschrift, der man die Maschine nicht ansehen soll, verlangen dasselbe: Sorgfalt bis in das letzte Detail.',
    },
    {
      title: 'Herkunft',
      text: 'Die Gruppe arbeitet von Cochem an der Mosel aus. Unter ihrem Dach stehen zwei Marken mit getrennten Aufgaben: Die MHL-Foundation Inc. forscht, MHL-Interactive entwickelt Software.',
    },
  ],
  closing: 'Mehr, wenn es so weit ist.',
};

export const brands: Brand[] = [
  {
    id: 'mhl-foundation',
    name: 'MHL-Foundation Inc.',
    navLabel: 'MHL-Foundation Inc.',
    task: 'Forschung und Hardware für die obere Atmosphäre.',
    logo: { src: '/brand/mhl-foundation-logo-hell.svg', alt: 'MHL-Foundation Inc.', width: 785, height: 604 },
    layout: 'foundation',
    projects: [
      {
        id: 'hoehenballon',
        name: 'Höhenballon',
        title: 'Oberhalb des Wetters',
        status: 'In Entwicklung',
        tone: 'active',
        facts: [
          { label: 'Marke', value: 'MHL-Foundation Inc.' },
          { label: 'Vorhaben', value: 'Höhenballon, Entwurf und Bau' },
          { label: 'Stand', value: 'In Entwicklung' },
          { label: 'Weitere Angaben', value: 'nach dem Flug' },
        ],
      },
    ],
  },
  {
    id: 'mhl-interactive',
    name: 'MHL-Interactive',
    navLabel: 'MHL-Interactive',
    task: 'Software. Im Einsatz: Scriptavelle, Handschrift auf digitalem Papier.',
    logo: { src: '/brand/scriptavelle-logo.svg', alt: 'Scriptavelle by MHL Interactive', width: 401, height: 92 },
    layout: 'interactive',
    projects: [
      {
        id: 'scriptavelle',
        name: 'Scriptavelle',
        title: 'Handschrift, die keine Hand geschrieben hat.',
        status: 'Online',
        tone: 'neutral',
        url: 'https://scriptavelle.netlify.app/',
        linkLabel: 'Scriptavelle öffnen',
      },
    ],
  },
];

export const navItems = [{ id: 'gruppe', label: 'Die Gruppe' }, ...brands.map((b) => ({ id: b.id, label: b.navLabel }))];

/** Kurzer Beispielsatz, einmal getippt und einmal als echte Scriptavelle-Handschrift */
export const sampleSentence = 'Über der Mosel liegt noch Nebel.';
