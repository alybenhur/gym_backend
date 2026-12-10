import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { Role } from '../../common/enums';
import { UsersService } from './users.service';

/** Crea el administrador inicial (ADMIN_EMAIL / ADMIN_PASSWORD) si aún no existe. */
@Injectable()
export class AdminSeeder implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminSeeder.name);

  constructor(
    private readonly users: UsersService,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const email = this.config.get<string>('ADMIN_EMAIL');
    const password = this.config.get<string>('ADMIN_PASSWORD');
    if (!email || !password) return;
    if (await this.users.findByEmail(email)) return;

    await this.users.create({
      email,
      passwordHash: await argon2.hash(password),
      role: Role.ADMIN,
      firstName: 'Administrador',
      lastName: 'Gimnasio',
      termsAcceptedAt: new Date(),
    });
    this.logger.log(`Administrador inicial creado: ${email}`);
  }
}
