/**
 * Safe redirect helper.
 *
 * Accepts a callback path only if it is a same-origin relative path:
 * - must start with a single '/'
 * - must not start with '//' (protocol-relative URL)
 * - must not contain a backslash
 * - must not contain a scheme ('://')
 * - must not contain control characters
 * - must not contain '..' (path traversal)
 *
 * Falls back to defaultPath ('/account' by default) otherwise.
 */
export function safeRedirect(callback: string | null, defaultPath: string | null = "/account"): string | null {
  if (!callback || typeof callback !== "string") {
    return defaultPath;
  }

  if (!callback.startsWith("/")) return defaultPath;
  if (callback.startsWith("//")) return defaultPath;
  if (callback.includes("\\")) return defaultPath;
  if (/:\/\//.test(callback)) return defaultPath;
  if (/[\u0000-\u001f\u007f]/.test(callback)) return defaultPath;
  if (callback.includes("..")) return defaultPath;

  return callback;
}
