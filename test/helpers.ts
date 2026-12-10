import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Connection } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';

export interface AuthBody {
  accessToken: string;
  refreshToken: string;
  user: Record<string, unknown> & {
    id: string;
    email: string;
    role: string;
    membership: {
      accessUntil?: string;
      trialEndsAt?: string;
      currentPlanType?: string;
      entriesAvailable?: number;
    };
  };
}

/** Levanta la app completa sobre una base de pruebas vacía (debe terminar en _test). */
export async function createTestApp() {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const conn = moduleRef.get<Connection>(getConnectionToken());
  if (!conn.name.endsWith('_test')) {
    throw new Error(`Base de datos de pruebas inesperada: ${conn.name}`);
  }
  await conn.dropDatabase();
  await Promise.all(Object.values(conn.models).map((m) => m.syncIndexes()));

  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();

  const api = () => request(app.getHttpServer());
  const close = async () => {
    await conn.dropDatabase();
    await app.close();
  };
  return { app, conn, api, close };
}

export const bearer = (token: string) => ({
  Authorization: `Bearer ${token}`,
});
