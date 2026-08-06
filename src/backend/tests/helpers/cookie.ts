import { Response } from "supertest";

// supertest types set-cookie headers as string[] | undefined, since a
// response might set none. Every test that needs the session cookie is
// already asserting (implicitly) that signup/login succeeded, so treat a
// missing cookie as a test bug worth failing loudly on, not a value worth
// silently threading `| undefined` through every call site.
export function getSessionCookie(res: Response): string {
  const cookie = res.headers["set-cookie"]?.[0];
  if (!cookie) {
    throw new Error("Expected response to set a session cookie, but it didn't.");
  }
  return cookie;
}
