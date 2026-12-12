// Sicherung speichern und importieren – eine gemeinsame Oberfläche für Einstellungen,
// Übersicht, Home-Bildschirm-Hinweis und den ersten Start als Web-App.

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { BackupError, buildBackupFile, describeImport, importBackup, readBackupFile, type Backup } from '../data/backup';
import { canShareFiles, downloadFile, shareFile } from '../export/deliver';
import { Dialog } from './ui';

export type BackupMsg = { kind: 'ok' | 'error'; text: string } | null;

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

function contents(b: Backup): string {
  const parts = [plural(b.docs.length, 'Dokument', 'Dokumente')];
  if (b.folders.length) parts.push(plural(b.folders.length, 'Ordner', 'Ordner'));
  if (b.hands.length) parts.push(plural(b.hands.length, 'eigene Handschrift', 'eigene Handschriften'));
  if (b.fonts.length) parts.push(plural(b.fonts.length, 'eigene Schrift', 'eigene Schriften'));
  if (b.prefs.handPresets.length) parts.push(plural(b.prefs.handPresets.length, 'Schreibprofil', 'Schreibprofile'));
  if (b.prefs.paperTemplates.length) parts.push(plural(b.prefs.paperTemplates.length, 'Papiervorlage', 'Papiervorlagen'));
  return parts.join(', ');
}

/**
 * Zustand und Oberfläche für Sicherungen. `ui` muss gerendert werden
 * (verstecktes Dateifeld, Bestätigung, „Jetzt sichern“).
 */
export function useBackup(onImported?: (text: string) => void) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'save' | 'read' | 'import' | null>(null);
  const [msg, setMsg] = useState<BackupMsg>(null);
  const [pending, setPending] = useState<{ backup: Backup; name: string } | null>(null);
  const [ready, setReady] = useState<File | null>(null);

  const deliver = useCallback(async (file: File, tapped: boolean) => {
    if (!canShareFiles(file)) {
      const r = await downloadFile(file);
      if (r.kind === 'error') setMsg({ kind: 'error', text: r.message });
      else if (r.kind !== 'cancelled') setMsg({ kind: 'ok', text: `Sicherung „${file.name}“ gespeichert. Bewahre sie in der Dateien-App oder einem Ordner deiner Wahl auf.` });
      return;
    }
    const r = await shareFile(file);
    if (r.kind === 'needs-tap' && !tapped) {
      setReady(file);
      return;
    }
    setReady(null);
    if (r.kind === 'error') setMsg({ kind: 'error', text: r.message });
    else if (r.kind === 'shared') setMsg({ kind: 'ok', text: `Sicherung „${file.name}“ an das Teilen-Menü übergeben. Wähle dort zum Beispiel „In Dateien sichern“.` });
  }, []);

  const save = useCallback(async () => {
    if (busy) return;
    setBusy('save');
    setMsg(null);
    try {
      const { file } = await buildBackupFile();
      await deliver(file, false);
    } catch (e) {
      setMsg({ kind: 'error', text: `Die Sicherung konnte nicht erstellt werden: ${(e as Error).message}` });
    } finally {
      setBusy(null);
    }
  }, [busy, deliver]);

  const pick = useCallback(() => {
    setMsg(null);
    inputRef.current?.click();
  }, []);

  /** Datei prüfen und Bestätigung zeigen (auch von außen, z. B. „Importieren“ in der Übersicht). */
  const openFile = useCallback(async (file: File) => {
    setBusy('read');
    setMsg(null);
    try {
      setPending({ backup: await readBackupFile(file), name: file.name });
    } catch (e) {
      setMsg({ kind: 'error', text: e instanceof BackupError ? e.message : 'Die Datei konnte nicht gelesen werden.' });
    } finally {
      setBusy(null);
    }
  }, []);

  const confirm = useCallback(async () => {
    if (!pending || busy === 'import') return;
    setBusy('import');
    try {
      const s = await importBackup(pending.backup);
      const text = describeImport(s) + (s.warnings.length ? ` ${s.warnings.join(' ')}` : '');
      setMsg({ kind: 'ok', text });
      setPending(null);
      onImported?.(text);
    } catch (e) {
      setMsg({ kind: 'error', text: `Import abgebrochen: ${(e as Error).message}. Bereits vorhandene Dokumente sind unverändert.` });
      setPending(null);
    } finally {
      setBusy(null);
    }
  }, [pending, busy, onImported]);

  const ui: ReactNode = (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        hidden
        data-backup-input
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void openFile(f);
        }}
      />
      {pending && (
        <Dialog
          title="Sicherung importieren"
          onClose={() => busy !== 'import' && setPending(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setPending(null)} disabled={busy === 'import'}>
                Abbrechen
              </button>
              <button type="button" className="btn btn-primary" data-autofocus data-action="backup-import-confirm" onClick={() => void confirm()} disabled={busy === 'import'}>
                {busy === 'import' ? 'Wird importiert …' : 'Importieren'}
              </button>
            </>
          }
        >
          <p>
            <strong>{pending.name}</strong>
            <br />
            Enthält: {contents(pending.backup)}.
          </p>
          <p className="hint">Vorhandene Dokumente werden nicht überschrieben. Was schon auf diesem Gerät ist, wird übersprungen. Hier geänderte Dokumente bleiben erhalten, die Fassung aus der Sicherung kommt als Kopie dazu.</p>
        </Dialog>
      )}
      {ready && (
        <div className="toast share-ready" role="status">
          <span>
            <strong>Deine Sicherung ist fertig.</strong>
          </span>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => void deliver(ready, true)}>
            Jetzt sichern
          </button>
          <button type="button" className="btn btn-ghost btn-small" aria-label="Schließen" onClick={() => setReady(null)}>
            ×
          </button>
        </div>
      )}
    </>
  );

  return { save, pick, openFile, busy, msg, setMsg, ui };
}

/** Kompakte Knopfreihe „Sicherung speichern“ / „Sicherung importieren“ mit Rückmeldung. */
export function BackupControls({ onImported }: { onImported?: (text: string) => void }) {
  const b = useBackup(onImported);
  return (
    <>
      <div className="button-row">
        <button type="button" className="btn btn-secondary" onClick={() => void b.save()} disabled={!!b.busy} data-action="backup-save">
          {b.busy === 'save' ? 'Sicherung wird erstellt …' : 'Sicherung speichern'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={b.pick} disabled={!!b.busy} data-action="backup-import">
          {b.busy === 'read' ? 'Wird geprüft …' : 'Sicherung importieren'}
        </button>
      </div>
      {b.msg && (
        <p className={`form-msg ${b.msg.kind}`} role={b.msg.kind === 'error' ? 'alert' : 'status'}>
          {b.msg.text}
        </p>
      )}
      {b.ui}
    </>
  );
}
