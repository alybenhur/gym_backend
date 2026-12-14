import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import * as os from 'node:os';
import { JwtAuthGuard, RolesGuard } from './common/guards';
import { createValidationPipe } from './common/pipes';
import { envValidationSchema } from './config/env.validation';
import { HealthController } from './health.controller';
import { TimeModule } from './common/time.service';
import { AuthModule } from './modules/auth/auth.module';
import { CheckInsModule } from './modules/check-ins/check-ins.module';
import { ExercisesModule } from './modules/exercises/exercises.module';
import { CyclesModule } from './modules/cycles/cycles.module';
import { MeasurementsModule } from './modules/measurements/measurements.module';
import { MediaModule } from './modules/media/media.module';
import { MembershipsModule } from './modules/memberships/memberships.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { PlansModule } from './modules/plans/plans.module';
import { PrescriptionModule } from './modules/prescription/prescription.module';
import { RoutinesModule } from './modules/routines/routines.module';
import { WorkoutsModule } from './modules/workouts/workouts.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
      validationOptions: { abortEarly: false },
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGODB_URI'),
        // El driver 7 carga `os` con import() dinámico, que Jest no permite: sin esto
        // el handshake sale sin metadatos y MongoDB rechaza la conexión en las pruebas.
        runtimeAdapters: { os },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [{ ttl: 60_000, limit: 120 }],
        skipIf: () => config.get<string>('NODE_ENV') === 'test',
      }),
    }),
    TimeModule,
    UsersModule,
    AuthModule,
    MembershipsModule,
    CheckInsModule,
    PlansModule,
    PaymentsModule,
    ExercisesModule,
    MediaModule,
    PrescriptionModule,
    RoutinesModule,
    WorkoutsModule,
    MeasurementsModule,
    CyclesModule,
  ],
  controllers: [HealthController],
  providers: [
    // El orden importa: límite de peticiones → autenticación → roles.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_PIPE, useFactory: createValidationPipe },
  ],
})
export class AppModule {}
