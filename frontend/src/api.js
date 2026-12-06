// Thin wrapper around the backend API (proxied to :4000 by Vite in dev).
const TOKEN_KEY = "issuerToken";
let configPromise;

async function request(path, opts = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY);
  const headers = { ...(opts.headers || {}) };
  if (token) headers.authorization = `Bearer ${token}`;
  if (opts.json) { headers["content-type"] = "application/json"; opts.body = JSON.stringify(opts.json); }
  const res = await fetch(`/api${path}`, { ...opts, headers });
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : await res.arrayBuffer();
  if (!res.ok) {
    if (res.status === 401) sessionStorage.removeItem(TOKEN_KEY);
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export const getConfig = () => (configPromise ||= request("/config"));
export const isLoggedIn = () => !!sessionStorage.getItem(TOKEN_KEY);
export const logout = () => sessionStorage.removeItem(TOKEN_KEY);
export async function login(apiKey) {
  const r = await request("/issuers/login", { method: "POST", json: { apiKey } });
  sessionStorage.setItem(TOKEN_KEY, r.token);
  return r;
}
export const listCredentials = () => request("/credentials");
export const issue = (form) => request("/credentials", { method: "POST", body: form });
export const revoke = (id, reason) => request(`/credentials/${id}/revoke`, { method: "POST", json: { reason } });
export const getPublicRecord = (id) => request(`/credentials/${id}`);
export const fetchCiphertext = (cid) => request(`/ipfs/${cid}`);
