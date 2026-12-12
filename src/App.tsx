// App-Hülle: Routing zwischen Landingpage, Bibliothek, Editor, Konto,
// Einstellungen, Admin und Rechtsseiten.

import { Suspense, useEffect, useState } from 'react';
import { lazyPage } from './lazyPage';
import { useAuth } from './backend/auth';
import { getDoc, initDocs, useLibrary, type DocRecord } from './data/docs';
import { Dashboard } from './pages/Dashboard';
import { Editor } from './pages/Editor';
import { navigate, routes, useRoute } from './router';
import { Snowfall, useFestive } from './components/Festive';
import { useTheme } from './theme';
import { migrateLegacyDraft } from './data/migrate';
import { initBackend } from './backend/session';
import { GuestClaimDialog, SystemBanners } from './components/Banners';
import { UpdateToast } from './components/PwaUi';
import { IntroGate } from './intro/IntroGate';
import { allDocs } from './data/docs';
import { markUsed, neutralGoesToOverview } from './start';

const SettingsPage = lazyPage(() => import('./pages/SettingsPage').then((m) => m?.SettingsPage));
const AccountPage = lazyPage(() => import('./pages/AccountPage').then((m) => m?.AccountPage));
const AdminPage = lazyPage(() => import('./pages/AdminPage').then((m) => m?.AdminPage));
const LegalPage = lazyPage(() => import('./pages/LegalPage').then((m) => m?.LegalPage));
const Landing = lazyPage(() => import('./pages/Landing').then((m) => m?.Landing));
const AboutPage = lazyPage(() => import('./pages/InfoPages').then((m) => m?.AboutPage));
const AiPage = lazyPage(() => import('./pages/InfoPages').then((m) => m?.AiPage));
const AuthCallback = lazyPage(() => import('./pages/AuthCallback').then((m) => m?.AuthCallback));

function EditorRoute({ id }: { id: string }) {
  const lib = useLibrary();
  const auth = useAuth();
  const [doc, setDoc] = useState<DocRecord | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    initDocs().then(() => alive && setDoc(getDoc(id) ?? null));
    return () => {
      alive = false;
    };
  }, [id]);
  // Dokumente eines Kontos werden erst sichtbar, wenn die Anmeldung beim Start
  // wiederhergestellt ist (z. B. Neuladen im Editor): dann erneut nachsehen.
  useEffect(() => {
    if (doc === null) {
      const d = getDoc(id);
      if (d) setDoc(d);
    }
  }, [lib, doc, id]);
  if (doc === undefined || !lib.loaded || (doc === null && auth.status === 'loading')) return <div className="page-loading">Dokument wird geöffnet …</div>;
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

/**
 * Neutraler Start (#/): Wiederkehrende Nutzer mit eigener Arbeit gelangen zur Übersicht,
 * Erstbesucher sehen die Startseite. Wartet höchstens kurz auf die lokale Bibliothek,
 * damit langsame Speicher die Oberfläche nicht blockieren.
 */
function NeutralStart() {
  const [decided, setDecided] = useState<'landing' | null>(null);
  useEffect(() => {
    let alive = true;
    const fallback = window.setTimeout(() => alive && setDecided('landing'), 1500);
    initDocs()
      .catch(() => undefined)
      .then(() => {
        if (!alive) return;
        window.clearTimeout(fallback);
        if (neutralGoesToOverview(allDocs())) {
          markUsed();
          navigate(routes.dashboard(), true);
        } else setDecided('landing');
      });
    return () => {
      alive = false;
      window.clearTimeout(fallback);
    };
  }, []);
  if (!decided) return <div className="page-loading" aria-busy="true" />;
  return <Landing />;
}

export default function App() {
  const route = useRoute();
  const festive = useFestive();
  useTheme();
  useEffect(() => {
    initDocs().then(migrateLegacyDraft);
    initBackend();
  }, []);

  let page: React.ReactNode;
  switch (route.name) {
    case 'editor':
      page = <EditorRoute id={route.id} />;
      break;
    case 'settings':
      page = <SettingsPage />;
      break;
    case 'account':
      page = <AccountPage tab={route.tab} />;
      break;
    case 'admin':
      page = <AdminPage />;
      break;
    case 'about':
      page = <AboutPage />;
      break;
    case 'ai':
      page = <AiPage />;
      break;
    case 'auth-callback':
      page = <AuthCallback />;
      break;
    case 'legal':
      page = <LegalPage page={route.page} />;
      break;
    case 'landing':
      page = route.neutral ? <NeutralStart /> : <Landing />;
      break;
    case 'dashboard':
    default:
      page = <Dashboard view={route.name === 'dashboard' ? route.view : 'alle'} />;
  }
  return (
    <div className="app-shell">
      <SystemBanners />
      {festive && (route.name === 'landing' || route.name === 'dashboard') && <Snowfall />}
      <div className="app-page">
        <Suspense fallback={<div className="page-loading">Wird geladen …</div>}>{page}</Suspense>
      </div>
      <GuestClaimDialog />
      <UpdateToast />
      <IntroGate />
    </div>
  );
}
