/**
 * Return type for Server Actions. Expected failures (validation, auth, conflicts) are
 * returned, not thrown, so the client can show them:
 *
 * `const result = await updateProfile(values); if (!result.ok) setError(result.error);`
 */
export type ActionResult<T = void> =
  | ([T] extends [void] ? { ok: true } : { ok: true; data: T })
  | { ok: false; error: string };
