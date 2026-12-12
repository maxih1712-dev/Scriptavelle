// Geometrie des echten Scriptavelle-Exports (A5, 600 dpi, 3496 × 4961 px,
// Text mit drei Leerzeilen davor), ausgemessen am PNG. Alle Werte in
// Export-Pixeln. Die Seite setzt das Blatt unterhalb des Bildes mit exakt
// denselben Linien fort und stellt die getippte Zeile auf eine echte Linie.
export const PAPER = {
  pitch: 189, // Linienabstand (8 mm)
  firstLine: 472, // Mitte der ersten Linie, ab Blattoberkante
  lineWidth: 4.4,
  lineColor: '#9EADC2',
  marginX: 3023.5, // Mitte der roten Randlinie
  marginColor: '#DB5454',
  textLeft: 392, // linke Kante der Handschrift
  handLine: 3, // Linie (ab 0), auf der die Handschrift steht
  typedLine: 1, // Linie für die getippte Fassung
  wide: { x0: 0, width: 3496, height: 2000 }, // Ausschnitt „scriptavelle-blatt“
  narrow: { x0: 250, width: 2200, height: 3300 }, // Ausschnitt „scriptavelle-blatt-hoch“
  narrowMax: 699, // bis zu dieser Breite (px) gilt der schmale Ausschnitt
};

/** Abstand vom Bildende bis zur nächsten Linie (Export-Pixel) */
export const continuationOffset = (height: number) => {
  const k = Math.ceil((height - PAPER.firstLine) / PAPER.pitch);
  return PAPER.firstLine + k * PAPER.pitch - height;
};
