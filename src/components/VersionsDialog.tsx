// Versionsverlauf eines Dokuments (nur mit Konto). Wiederherstellen ersetzt den
// Inhalt im Editor; der bisherige Stand wird vorher auf dem Server gesichert.

import { useEffect, useState } from 'react';
import { getSupabase, germanError } from '../backend/client';
import { listVersions, markRestore, syncNow } from '../backend/sync';
import { Dialog } from './ui';

type Version = Awaited<ReturnType<typeof listVersions>>[number];

const dt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function VersionsDialog({ docId, onRestore, onClose }: { docId: string; onRestore: (v: { title: string; body: string; settings: Record<string, unknown> }) => void; onClose: () => void }) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Version | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        // aktuellen Stand zuerst hochladen, damit er im Verlauf landen kann
        await syncNow();
        const sb = await getSupabase();
        if (!sb) throw new Error('Kein Server eingerichtet');
        const v = await listVersions(sb, docId);
        if (alive) setVersions(v);
      } catch (e) {
        if (alive) setError(germanError(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [docId]);

  const restore = async () => {
    if (!selected) return;
    setBusy(true);
    await syncNow().catch(() => undefined);
    markRestore(docId);
    onRestore({ title: selected.title, body: selected.body, settings: selected.settings });
    onClose();
  };

  return (
    <Dialog
      title="Versionsverlauf"
      wide
      onClose={onClose}
      footer={
        <>
          <span className="hint">Ältere Fassungen werden höchstens alle 10 Minuten gesichert (bis zu 50 je Dokument).</span>
          <button type="button" className="btn btn-primary" disabled={!selected || busy} onClick={restore}>
            Diese Fassung wiederherstellen
          </button>
        </>
      }
    >
      {error && <p className="form-msg error">{error}</p>}
      {!versions && !error && <p className="hint">Verlauf wird geladen …</p>}
      {versions && versions.length === 0 && <p>Noch keine älteren Fassungen. Sobald du das Dokument über längere Zeit bearbeitest, erscheinen sie hier.</p>}
      {versions && versions.length > 0 && (
        <div className="versions">
          <ul className="version-list" role="listbox" aria-label="Fassungen">
            {versions.map((v) => (
              <li key={v.id}>
                <button type="button" role="option" aria-selected={selected?.id === v.id} className={selected?.id === v.id ? 'active' : ''} onClick={() => setSelected(v)}>
                  <strong>{dt.format(new Date(v.created_at))}</strong>
                  <span className="hint">
                    {v.title || 'Ohne Titel'} · {v.body.length.toLocaleString('de-DE')} Zeichen
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <pre className="version-preview">{selected ? selected.body || '(leer)' : 'Wähle links eine Fassung, um sie anzusehen.'}</pre>
        </div>
      )}
    </Dialog>
  );
}
