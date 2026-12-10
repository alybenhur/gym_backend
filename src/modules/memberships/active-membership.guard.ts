import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Role } from '../../common/enums';
import { appError } from '../../common/errors';
import type { AuthUser } from '../../common/types';
import { UsersService } from '../users/users.service';
import { MembershipsService } from './memberships.service';

/**
 * Funciones premium (rutinas): el cliente necesita acceso vigente por tiempo
 * o entradas disponibles. Recepción y administración siempre pasan.
 * Si vence, puede iniciar sesión, ver su membresía y pagar, pero no usar esto.
 */
@Injectable()
export class ActiveMembershipGuard implements CanActivate {
  constructor(
    private readonly users: UsersService,
    private readonly memberships: MembershipsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const auth = context.switchToHttp().getRequest<{ user?: AuthUser }>().user;
    if (!auth) return false;
    if (auth.role !== Role.CLIENT) return true;
    const user = await this.users.findById(auth.id);
    const m = user?.membership;
    if (this.memberships.hasTimeAccess(m) || (m?.entriesAvailable ?? 0) > 0) {
      return true;
    }
    throw appError(
      HttpStatus.FORBIDDEN,
      'MEMBERSHIP_EXPIRED',
      'Tu membresía no está vigente. Renueva tu plan para usar las rutinas',
    );
  }
}
