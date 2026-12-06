import { navigate, routes } from '../router';
import { createDoc, type DocRecord } from './docs';

/** Neues Dokument anlegen und im Editor öffnen. */
export async function openNewDoc(init: Partial<DocRecord> = {}) {
  const d = await createDoc(init);
  navigate(routes.doc(d.id));
  return d;
}
