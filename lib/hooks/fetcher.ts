/** An API error with the server's message and HTTP status. */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/**
 * Calls one of our own API routes and returns the JSON body. A non-2xx
 * response throws ApiError carrying the server's `error` message.
 * The session cookie goes along automatically (same origin).
 */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  // FormData (file uploads) must not get a JSON header: the browser sets
  // the multipart one itself, with the boundary the server needs.
  const json = !!init?.body && !(init.body instanceof FormData);
  const res = await fetch(url, {
    ...init,
    headers: json ? { "Content-Type": "application/json", ...init?.headers } : init?.headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong. Please try again.", res.status);
  return data as T;
}

/** For SWR: `useSWR(url, fetcher)`. */
export const fetcher = <T>(url: string) => api<T>(url);
