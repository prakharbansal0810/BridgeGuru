import { TestResponse } from "./testRequest";

// Ported verbatim from src/backend/tests/helpers/cookie.ts: every test that
// needs the session cookie is already asserting (implicitly) that
// signup/login succeeded, so treat a missing cookie as a test bug worth
// failing loudly on, not a value worth silently threading `| undefined`
// through every call site.
export function getSessionCookie(res: TestResponse): string {
  const setCookie = res.headers["set-cookie"];
  const cookie = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  if (!cookie) {
    throw new Error("Expected response to set a session cookie, but it didn't.");
  }
  return cookie;
}
