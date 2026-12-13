import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './styles/platform.css';
import './styles/fonts.css';
import App from './App';
import { registerPwa } from './pwa/pwa';
import { markVersionStart } from './data/updateIntro';

// Erster Start dieser Hauptversion (für die einmalige Update-Vorstellung, §16)
markVersionStart();

registerPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
