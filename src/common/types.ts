import { Role } from './enums';

/** Usuario autenticado que queda en `request.user`. */
export interface AuthUser {
  id: string;
  email: string;
  role: Role;
}

export interface AccessTokenPayload {
  sub: string;
  role: Role;
  type: 'access';
}

/** Token del QR de ingreso: dura segundos y solo sirve para escanear. */
export interface CheckInTokenPayload {
  sub: string;
  type: 'checkin';
}

export interface RefreshTokenPayload {
  sub: string;
  type: 'refresh';
  jti: string;
}
