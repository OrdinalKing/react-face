const BASE = '/api';
const TOKEN_KEY = 'face-auth-token';

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch (err) {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch (err) {
    /* private mode — token simply will not persist */
  }
}

class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function request(path, { method = 'GET', body, auth = false } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(BASE + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (err) {
    throw new ApiError('Cannot reach the API. Is the server running on port 4000?', 0, null);
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch (err) {
    /* empty or non-JSON body */
  }

  if (!response.ok) {
    const message = payload && payload.error ? payload.error : `Request failed (${response.status})`;
    throw new ApiError(message, response.status, payload);
  }
  return payload;
}

export const api = {
  register: (username, displayName, descriptors) =>
    request('/auth/register', {
      method: 'POST',
      body: { username, displayName, descriptors: descriptors.map(toPlainArray) }
    }),

  challenge: (username) => request('/auth/challenge', { method: 'POST', body: { username } }),

  login: (username, challengeId, descriptor) =>
    request('/auth/login', {
      method: 'POST',
      body: { username, challengeId, descriptor: toPlainArray(descriptor) }
    }),

  me: () => request('/auth/me', { auth: true }),

  events: () => request('/auth/events', { auth: true }),

  templates: () => request('/auth/templates', { auth: true }),

  addTemplate: (descriptors) =>
    request('/auth/templates', {
      method: 'POST',
      auth: true,
      body: { descriptors: descriptors.map(toPlainArray) }
    }),

  removeTemplate: (id) =>
    request(`/auth/templates/${id}`, { method: 'DELETE', auth: true }),

  health: () => request('/health')
};

/** Float32Array -> plain array, so JSON.stringify does not turn it into an object. */
function toPlainArray(descriptor) {
  return Array.from(descriptor);
}

export { ApiError };
