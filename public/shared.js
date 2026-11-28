export const el = (tag, className, content) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content != null) element.textContent = content;
  return element;
};

export const euro = cents =>
  new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(cents / 100);

export async function api(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(path, { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error ?? 'Richiesta non riuscita.'), { status: response.status });
  return data;
}

export function message(node, text = '') {
  node.textContent = text;
  node.hidden = !text;
}

export const errorText = error => error.status ? error.message : 'Connessione interrotta. Riprova tra poco.';
