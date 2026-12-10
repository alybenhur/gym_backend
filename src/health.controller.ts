import { Controller, Get } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiTags } from '@nestjs/swagger';
import { Connection, ConnectionStates } from 'mongoose';
import { Public } from './common/decorators';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  /** Estado de la API y de la base de datos. */
  @Public()
  @Get()
  check() {
    return {
      status: 'ok',
      database:
        this.connection.readyState === ConnectionStates.connected
          ? 'up'
          : 'down',
      time: new Date().toISOString(),
    };
  }
}
