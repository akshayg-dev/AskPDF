const API_BASE = (
  import.meta.env?.VITE_API_URL || 'http://localhost:3000'
).replace(/\/$/, '');

let accessToken = null;
let refreshInFlight = null;

export class ApiError extends Error {
  constructor(message, { status = 0, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export const setAccessToken = (token) => {
  accessToken = token || null;
};

export const getAccessToken = () => accessToken;

const notifySessionExpired = () => {
  accessToken = null;
  if (typeof window !== 'undefined')
    window.dispatchEvent(new Event('askpdf:session-expired'));
};

const responsePayload = async (response) => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

const toApiError = (response, payload) => {
  const retryAfter = Number(response.headers?.get?.('retry-after'));
  const details = {
    ...payload?.details,
    ...(Number.isFinite(retryAfter) && retryAfter > 0
      ? { retryAfterMs: retryAfter * 1000 }
      : {}),
  };
  return new ApiError(
    payload?.message || `Request failed (${response.status})`,
    {
      status: response.status,
      details: Object.keys(details).length ? details : undefined,
    },
  );
};

export const refreshSession = () => {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const response = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const payload = await responsePayload(response);
      if (!response.ok || !payload?.data?.accessToken) {
        throw toApiError(response, payload);
      }
      accessToken = payload.data.accessToken;
      return accessToken;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
};

const requestHeaders = (headers, token, body) => {
  const result = new Headers(headers);
  result.set('Accept', 'application/json');
  if (token) result.set('Authorization', `Bearer ${token}`);
  if (
    body !== undefined &&
    !(body instanceof FormData) &&
    !result.has('Content-Type')
  ) {
    result.set('Content-Type', 'application/json');
  }
  return result;
};

export const apiRequest = async (
  path,
  { method = 'GET', body, headers, auth = true, retryAuth = true, signal } = {},
) => {
  const run = () =>
    fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers: requestHeaders(headers, auth ? accessToken : null, body),
      ...(body !== undefined
        ? { body: body instanceof FormData ? body : JSON.stringify(body) }
        : {}),
      ...(signal ? { signal } : {}),
    });

  let response = await run();
  if (
    auth &&
    retryAuth &&
    response.status === 401 &&
    path !== '/api/auth/refresh'
  ) {
    try {
      await refreshSession();
      response = await run();
    } catch {
      notifySessionExpired();
      throw new ApiError('Your session has expired. Sign in to continue.', {
        status: 401,
      });
    }
  }
  if (auth && response.status === 401) notifySessionExpired();

  const payload = await responsePayload(response);
  if (!response.ok) throw toApiError(response, payload);
  return payload;
};

const uploadAttempt = (form, onProgress, retried = false) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/api/documents`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Accept', 'application/json');
    if (accessToken)
      xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable)
        onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onerror = () =>
      reject(
        new ApiError(
          'Network error while uploading PDFs. Check your connection and try again.',
        ),
      );
    xhr.onabort = () => reject(new ApiError('Upload was cancelled.'));
    xhr.onload = async () => {
      let payload;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        payload = null;
      }
      if (xhr.status === 401 && !retried) {
        try {
          await refreshSession();
        } catch {
          notifySessionExpired();
          reject(
            new ApiError('Your session has expired. Sign in to continue.', {
              status: 401,
            }),
          );
          return;
        }
        try {
          resolve(await uploadAttempt(form, onProgress, true));
        } catch (error) {
          reject(error);
        }
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        if (xhr.status === 401) notifySessionExpired();
        const error = toApiError({ status: xhr.status }, payload);
        if (Array.isArray(payload?.data?.failures)) {
          error.details = {
            ...error.details,
            uploadFailures: payload.data.failures,
          };
        }
        reject(error);
        return;
      }
      onProgress?.(100);
      resolve(payload);
    };
    xhr.send(form);
  });

export const uploadDocuments = async (files, onProgress) => {
  const form = new FormData();
  files.forEach((file) => form.append('pdf', file));
  return uploadAttempt(form, onProgress);
};

const parseSseBlock = (block) => {
  let event = 'message';
  const data = [];
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
  }
  if (!data.length) return null;
  try {
    return { event, payload: JSON.parse(data.join('\n')) };
  } catch {
    return null;
  }
};

export const streamChat = async (input, { onToken, signal } = {}) => {
  const send = () =>
    fetch(`${API_BASE}/api/chat/stream`, {
      method: 'POST',
      credentials: 'include',
      headers: requestHeaders(
        { 'Content-Type': 'application/json' },
        accessToken,
        input,
      ),
      body: JSON.stringify(input),
      ...(signal ? { signal } : {}),
    });

  let response = await send();
  if (response.status === 401) {
    try {
      await refreshSession();
      response = await send();
    } catch {
      notifySessionExpired();
      throw new ApiError('Your session has expired. Sign in to continue.', {
        status: 401,
      });
    }
  }
  if (response.status === 401) notifySessionExpired();
  if (!response.ok) throw toApiError(response, await responsePayload(response));
  if (!response.body)
    throw new ApiError('The chat stream was unavailable. Please try again.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result = null;
  let streamComplete = false;
  const handleBlock = (block) => {
    const parsed = parseSseBlock(block);
    if (!parsed) return;
    if (parsed.event === 'token') onToken?.(parsed.payload.text || '');
    if (parsed.event === 'done') result = parsed.payload;
    if (parsed.event === 'error')
      throw new ApiError(
        parsed.payload.message || 'The answer stream failed.',
        {
          status: parsed.payload.status || 503,
          details: parsed.payload.retryAfterMs
            ? { retryAfterMs: parsed.payload.retryAfterMs }
            : undefined,
        },
      );
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() || '';
      for (const block of blocks) handleBlock(block);
      if (done) break;
    }
    if (buffer.trim()) handleBlock(buffer);
    streamComplete = true;
  } finally {
    if (!streamComplete) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (!result)
    throw new ApiError('The answer stream ended before the answer was saved.');
  return result;
};

export const authApi = {
  async login(credentials) {
    const response = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: credentials,
      auth: false,
      retryAuth: false,
    });
    setAccessToken(response.data.accessToken);
    return response.data.user;
  },
  register: (details) =>
    apiRequest('/api/auth/register', {
      method: 'POST',
      body: details,
      auth: false,
      retryAuth: false,
    }),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),
  me: () => apiRequest('/api/auth/me'),
  changePassword: (credentials) =>
    apiRequest('/api/auth/change-password', {
      method: 'PATCH',
      body: credentials,
    }),
};

export const documentsApi = {
  list: (page = 1, limit = 100) =>
    apiRequest(`/api/documents?page=${page}&limit=${limit}`),
  rename: (id, title) =>
    apiRequest(`/api/documents/${id}`, { method: 'PATCH', body: { title } }),
  remove: (id) => apiRequest(`/api/documents/${id}`, { method: 'DELETE' }),
  reprocess: (id) =>
    apiRequest(`/api/documents/${id}/reprocess`, { method: 'POST' }),
};

export const conversationsApi = {
  list: () => apiRequest('/api/chat/conversations'),
  messages: (id) => apiRequest(`/api/chat/conversations/${id}/messages`),
  remove: (id) =>
    apiRequest(`/api/chat/conversations/${id}`, { method: 'DELETE' }),
  rename: (id, title) =>
    apiRequest(`/api/chat/conversations/${id}/title`, {
      method: 'PATCH',
      body: { title },
    }),
  setPinned: (id, pinned) =>
    apiRequest(`/api/chat/conversations/${id}/pin`, {
      method: 'PATCH',
      body: { pinned },
    }),
};
