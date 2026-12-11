import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';

/** Configuración compartida por main.ts y las pruebas e2e. */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);
  // Detrás de nginx: la IP real del cliente viene en X-Forwarded-For. Solo se
  // confía en el proxy local, así el límite de peticiones cuenta por cliente.
  const http = app.getHttpAdapter().getInstance() as {
    set?: (key: string, value: unknown) => void;
  };
  http.set?.('trust proxy', 'loopback');
  app.use(helmet());
  app.setGlobalPrefix('api');
  const origins = config.get<string>('CORS_ORIGINS', '*');
  app.enableCors({
    origin: origins === '*' ? true : origins.split(',').map((o) => o.trim()),
  });
}
