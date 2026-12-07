// Zeigt die Eröffnungsanimation höchstens einmal pro Sitzung, nur wenn sie in
// den Einstellungen aktiv ist und nicht auf technischen Seiten (Anmelde-Rückkehr).

import { useState } from 'react';
import { MHL_INTRO } from '../branding/intro';
import { BRAND } from '../branding/brand';
import { BrandMark } from '../components/Brand';
import { getPrefs } from '../data/prefs';
import { initialAuthHash } from '../router';
import { StudioIntro } from './StudioIntro';

const KEY = 'scriptavelle.intro.shown';

function shouldShow(): boolean {
  try {
    if (sessionStorage.getItem(KEY)) return false;
  } catch {
    return false;
  }
  if (!getPrefs().intro) return false;
  if (initialAuthHash || location.hash.startsWith('#/auth')) return false;
  if (new URLSearchParams(location.search).has('nointro')) return false;
  return true;
}

export function IntroGate() {
  const [show, setShow] = useState(() => {
    const yes = shouldShow();
    // sofort merken: auch wer während der Animation neu lädt, sieht sie in dieser Sitzung nicht noch einmal
    if (yes)
      try {
        sessionStorage.setItem(KEY, '1');
      } catch {
        /* egal */
      }
    return yes;
  });
  if (!show) return null;
  const done = () => setShow(false);
  return (
    <StudioIntro
      config={MHL_INTRO}
      sound={getPrefs().introSound}
      onDone={done}
      product={
        <div className="intro-product-logo">
          <BrandMark size={76} />
          <span className="intro-product-name">{BRAND.product}</span>
          <span className="intro-product-claim">{BRAND.slogan}</span>
        </div>
      }
    />
  );
}
