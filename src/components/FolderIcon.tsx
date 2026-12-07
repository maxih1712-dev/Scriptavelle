// Ordnersymbole und -farben der Bibliothek.

import type { FolderColor, FolderIcon as IconId } from '../data/docs';

export const FOLDER_COLOR_HEX: Record<FolderColor, string> = {
  ink: '#1f2d78',
  sky: '#2f7fc4',
  teal: '#1d8484',
  green: '#3a8a4c',
  amber: '#c0851a',
  coral: '#d0603c',
  rose: '#c14872',
  violet: '#6a4fbf',
  slate: '#5b6474',
};

export const FOLDER_COLOR_LABEL: Record<FolderColor, string> = {
  ink: 'Tintenblau',
  sky: 'Himmelblau',
  teal: 'Petrol',
  green: 'Grün',
  amber: 'Bernstein',
  coral: 'Koralle',
  rose: 'Rosé',
  violet: 'Violett',
  slate: 'Schiefer',
};

export const FOLDER_ICON_LABEL: Record<IconId, string> = {
  folder: 'Ordner',
  book: 'Buch',
  math: 'Mathe',
  flask: 'Labor',
  globe: 'Welt',
  pen: 'Stift',
  music: 'Musik',
  star: 'Stern',
  heart: 'Herz',
  leaf: 'Natur',
  code: 'Informatik',
  clock: 'Termine',
};

const PATHS: Record<IconId, string> = {
  folder: 'M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
  book: 'M5 4.5h10.5a2.5 2.5 0 0 1 2.5 2.5v13H7.5A2.5 2.5 0 0 1 5 17.5zM5 17.5A2.5 2.5 0 0 1 7.5 15H18',
  math: 'M5 7.5h6M8 4.5v6M14 7.5h5M5.5 14l4 4M9.5 14l-4 4M14 15h5M14 18.5h5',
  flask: 'M9.5 3.5h5M10.3 3.5v6.2L5.2 18.4A1.8 1.8 0 0 0 6.8 21h10.4a1.8 1.8 0 0 0 1.6-2.6l-5.1-8.7V3.5M7.6 15h8.8',
  globe: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c2.4 2.5 3.5 5.3 3.5 8.5s-1.1 6-3.5 8.5c-2.4-2.5-3.5-5.3-3.5-8.5s1.1-6 3.5-8.5',
  pen: 'M4.5 19.5l1.1-4.3L16 4.8a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.8 18.4zM14.2 6.6l3.2 3.2',
  music: 'M9 17.5V6.2l10-2v11.3M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  star: 'M12 3.8l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8z',
  heart: 'M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.1a4.3 4.3 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20z',
  leaf: 'M5.5 19.5C5 11 10 5 19.5 4.5 19.5 13.5 14 19 6 19M5.5 19.5l7.5-7.5',
  code: 'M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5M13.5 5l-3 14',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
};

export function FolderGlyph({ icon, size = 20 }: { icon: IconId; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d={PATHS[icon] ?? PATHS.folder} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
