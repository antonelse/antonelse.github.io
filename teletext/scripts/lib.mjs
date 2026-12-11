// Small helpers shared by the sync scripts: a polite fetch (identifies itself, 25 s timeout), warnings that show up
// as annotations in a GitHub Action run, and a detector for bot-check pages (which are never worked around).
export const UA = 'Mozilla/5.0 (compatible; gigantext-sync/1.0)';
export const warn = (m) => console.log((process.env.GITHUB_ACTIONS ? '::warning::' : 'WARN: ') + m);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const get = async (url, init = {}) => {
  const r = await fetch(url, { ...init, headers: { 'user-agent': UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r;
};
export const getJSON = async (url, init) => (await get(url, { ...init, headers: { accept: 'application/json', ...((init || {}).headers || {}) } })).json();
export const getText = async (url) => (await get(url)).text();
export const isChallenge = (html) => /_fs-ch|Client Challenge/i.test(html.slice(0, 6000)) && html.length < 20000;
