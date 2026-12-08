import { Role } from '@prisma/client';

/** The claims of an access token, and the user that JwtStrategy puts on the request. */
export interface JwtPayload {
  sub: string;
  email: string;
  role: Role;
}
