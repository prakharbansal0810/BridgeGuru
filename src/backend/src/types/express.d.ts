import { Role } from "@prisma/client";

// Module augmentation: attaches the resolved session user to every request
// once the session middleware has run, so route handlers get typed access
// without re-declaring the shape everywhere.
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        displayName: string;
        roles: Role[];
      };
      sessionId?: string;
    }
  }
}

export {};
