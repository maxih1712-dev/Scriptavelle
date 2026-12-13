// Einfügefeld für „Text einfügen“, wenn die Zwischenablage nicht direkt gelesen werden darf
// (Berechtigung verweigert, leer oder ohne API). Nutzt die native Einfügemöglichkeit und
// denselben Umwandler wie der Editor (HTML-Tabellen, Fettschrift, Formeln).

import { useRef, useState } from 'react';
import { convertClipboard } from '../engine/paste';
import { normalizeText } from '../engine/parse';
import { Dialog } from './ui';

const apple = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

export type PasteReason = 'denied' | 'empty' | 'unsupported';

export function PasteSheet({ reason, onCancel, onSubmit }: { reason: PasteReason; onCancel: () => void; onSubmit: (text: string) => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const ready = text.trim().length > 0;
  const submit = () => {
    if (!ready || busy) return;
    setBusy(true);
    onSubmit(normalizeText(text));
  };
  return (
    <Dialog
      title="Text einfügen"
      onClose={onCancel}
      className="paste-sheet"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Abbrechen
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={!ready || busy} aria-describedby={ready ? undefined : 'paste-why'} data-action="paste-submit">
            {busy ? 'Wird geöffnet …' : 'Übernehmen'}
          </button>
        </>
      }
    >
      <label htmlFor="paste-field" className="paste-label">
        {reason === 'empty' ? 'Die Zwischenablage ist leer. Kopiere zuerst deinen Text oder tippe ihn hier ein.' : 'Halte das Textfeld gedrückt und wähle „Einsetzen“.'}
      </label>
      <textarea
        id="paste-field"
        ref={ref}
        className="text-field textarea paste-field"
        value={text}
        rows={8}
        data-autofocus
        placeholder="Text hier einsetzen …"
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => {
          const plain = e.clipboardData.getData('text/plain');
          const html = e.clipboardData.getData('text/html');
          if (!plain && !html) return;
          const converted = convertClipboard(plain, html);
          if (converted !== plain) {
            e.preventDefault();
            const el = e.currentTarget;
            const next = el.value.slice(0, el.selectionStart) + converted + el.value.slice(el.selectionEnd);
            setText(next);
          }
        }}
      />
      <p className="hint" id="paste-why">
        {ready ? 'Danach siehst du eine Vorschau und kannst direkt für Goodnotes teilen.' : `Mit Tastatur: ${apple() ? '⌘ + V' : 'Strg + V'}. „Übernehmen“ wird aktiv, sobald Text im Feld steht.`}
      </p>
    </Dialog>
  );
}
