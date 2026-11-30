const KLJUC = 'erv_token';

export function getToken() {
  try {
    return sessionStorage.getItem(KLJUC);
  } catch {
    return null;
  }
}

export function setToken(t) {
  try {
    if (t) sessionStorage.setItem(KLJUC, t);
    else sessionStorage.removeItem(KLJUC);
  } catch {
    /* storage nedostupan (npr. iframe sa blokiranim kolačićima) */
  }
}

export async function api(putanja, { method = 'GET', body } = {}) {
  const headers = {};
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${import.meta.env.BASE_URL}api${putanja}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(json.error || res.statusText);
    e.status = res.status;
    throw e;
  }
  return json;
}
