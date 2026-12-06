// App-Hülle: Routing zwischen Landingpage, Bibliothek, Editor, Konto,
// Einstellungen, Admin und Rechtsseiten.

import { lazy, Suspense, useEffect, useState } from 'react';
import { getDoc, initDocs, useLibrary, type DocRecord } from './data/docs';
import { Dashboard } from './pages/Dashboard';
import { Editor } from './pages/Editor';
import { navigate, routes, useRoute } from './router';
import { useTheme } from './theme';
import { migrateLegacyDraft } from './data/migrate';

const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

function EditorRoute({ id }: { id: string }) {
  const lib = useLibrary();
  const [doc, setDoc] = useState<DocRecord | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    initDocs().then(() => alive && setDoc(getDoc(id) ?? null));
    return () => {
      alive = false;
    };
  }, [id]);
  if (doc === undefined || !lib.loaded) return <div className="page-loading">Dokument wird geöffnet …</div>;
  if (doc === null)
    return (
      <div className="page-empty">
        <h1>Dokument nicht gefunden</h1>
        <p>Es wurde gelöscht oder liegt auf einem anderen Gerät.</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate(routes.dashboard())}>
          Zur Bibliothek
        </button>
      </div>
    );
  return <Editor key={doc.id} doc={doc} />;
}

export default function App() {
  const route = useRoute();
  useTheme();
  useEffect(() => {
    initDocs().then(migrateLegacyDraft);
  }, []);

  let page: React.ReactNode;
  switch (route.name) {
    case 'editor':
      page = <EditorRoute id={route.id} />;
      break;
    case 'settings':
      page = <SettingsPage />;
      break;
    case 'dashboard':
    default:
      page = <Dashboard view={route.name === 'dashboard' ? route.view : 'alle'} />;
  }
  return <Suspense fallback={<div className="page-loading">Wird geladen …</div>}>{page}</Suspense>;
}
