import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  AccessPlanType,
  Goal,
  Injury,
  Level,
  Role,
  Sex,
  UserStatus,
} from '../../../common/enums';

/** Datos físicos que usa el motor de prescripción de rutinas. */
@Schema({ _id: false })
export class Profile {
  @Prop({ type: Date })
  birthDate?: Date;

  @Prop({ type: String, enum: Sex })
  sex?: Sex;

  @Prop({ type: Number, min: 20, max: 400 })
  weightKg?: number;

  @Prop({ type: Number, min: 100, max: 250 })
  heightCm?: number;

  @Prop({ type: String, enum: Level })
  level?: Level;

  @Prop({ type: String, enum: Goal })
  goal?: Goal;

  @Prop({ type: [String], enum: Injury, default: [] })
  injuries: Injury[];

  @Prop({ type: Number, min: 1, max: 7 })
  daysPerWeek?: number;

  @Prop({ type: Number, min: 15, max: 240 })
  minutesPerSession?: number;
}
export const ProfileSchema = SchemaFactory.createForClass(Profile);

/** Estado de acceso. La lógica de pagos y prueba gratuita llega en la fase 3. */
@Schema({ _id: false })
export class Membership {
  @Prop({ default: false })
  trialUsed: boolean;

  @Prop({ type: Date })
  trialStartedAt?: Date;

  @Prop({ type: Date })
  trialEndsAt?: Date;

  /** Acceso por tiempo: prueba, mes calendario o pase diario. */
  @Prop({ type: Date })
  accessUntil?: Date;

  @Prop({ type: String, enum: AccessPlanType, default: null })
  currentPlanType: AccessPlanType | null;

  /** Saldo de paquetes de entradas vigentes (copia de lectura). */
  @Prop({ default: 0 })
  entriesAvailable: number;
}
export const MembershipSchema = SchemaFactory.createForClass(Membership);

/** Sesión abierta en un dispositivo (hash del refresh token). */
@Schema({ _id: false })
export class Session {
  @Prop({ required: true })
  hash: string;

  @Prop({ required: true })
  expiresAt: Date;

  @Prop({ type: Date, default: () => new Date() })
  createdAt: Date;
}
export const SessionSchema = SchemaFactory.createForClass(Session);

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true, select: false })
  passwordHash: string;

  @Prop({ type: String, enum: Role, default: Role.CLIENT })
  role: Role;

  @Prop({ required: true, trim: true })
  firstName: string;

  @Prop({ required: true, trim: true })
  lastName: string;

  @Prop({ type: String, trim: true })
  phone?: string;

  @Prop({ type: String })
  avatarUrl?: string;

  @Prop({ type: String, enum: UserStatus, default: UserStatus.ACTIVE })
  status: UserStatus;

  @Prop({ type: ProfileSchema, default: () => ({}) })
  profile: Profile;

  @Prop({ type: MembershipSchema, default: () => ({}) })
  membership: Membership;

  @Prop({ type: [SessionSchema], default: [], select: false })
  sessions: Session[];

  /** Aceptación de términos y política de tratamiento de datos. */
  @Prop({ type: Date })
  termsAcceptedAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
// Un teléfono por cuenta (evita repetir la prueba gratuita); los usuarios sin teléfono no chocan.
UserSchema.index({ phone: 1 }, { unique: true, sparse: true });
