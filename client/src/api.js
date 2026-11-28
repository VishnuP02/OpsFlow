// Thin client for the OpsFlow API. The JWT lives in sessionStorage so it is
// cleared when the tab closes; it is sent as a Bearer token on every request.
const TOKEN_KEY = "opsflow-token";

let token = null;
try {
  token = sessionStorage.getItem(TOKEN_KEY);
} catch {
  token = null;
}

let onUnauthorized = null;

export function getToken() {
  return token;
}

export function setToken(value) {
  token = value;
  try {
    if (value) sessionStorage.setItem(TOKEN_KEY, value);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage can be unavailable (private mode); the in-memory token still works.
  }
}

// Called when the server rejects a token we were holding (expired, account
// disabled), so the app can return to the sign-in screen.
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request(path, { method = "GET", body } = {}) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection.", 0, null);
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401 && token && onUnauthorized) onUnauthorized();
    throw new ApiError(data?.message || response.statusText, response.status, data);
  }

  return data;
}

export const api = {
  login: (email, password) => request("/auth/login", { method: "POST", body: { email, password } }),
  register: (email, password) =>
    request("/auth/register", { method: "POST", body: { email, password } }),
  me: () => request("/auth/me"),
  refresh: () => request("/auth/refresh", { method: "POST" }),
  logout: () => request("/auth/logout", { method: "POST" }),

  listRequests: () => request("/requests"),
  createRequest: (payload) => request("/requests", { method: "POST", body: payload }),
  updateStatus: (id, status) =>
    request(`/requests/${id}/status`, { method: "PATCH", body: { status } }),
  deleteRequest: (id) => request(`/requests/${id}`, { method: "DELETE" }),

  listUsers: () => request("/admin/users"),
  updateUser: (id, changes) => request(`/admin/users/${id}`, { method: "PATCH", body: changes }),
  unlockUser: (id) => request(`/admin/users/${id}/unlock`, { method: "POST" }),
  listAudit: (limit = 100) => request(`/admin/audit?limit=${limit}`),
};
