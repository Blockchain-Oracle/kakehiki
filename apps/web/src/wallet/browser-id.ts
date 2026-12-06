const BROWSER_ID = "kakehiki.browser-id";

/**
 * This browser's random ID, made once and kept: it asks for one test account per browser, and it holds this browser's
 * Activity rows and their locks (the server keeps only a hash of it). Sent in a header, never in a URL.
 */
export function browserId(): string {
  let id = localStorage.getItem(BROWSER_ID);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(BROWSER_ID, id);
  }
  return id;
}

export const BROWSER_HEADER = "x-kakehiki-browser";
