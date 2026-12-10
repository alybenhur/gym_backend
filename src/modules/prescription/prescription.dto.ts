import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsMongoId,
} from 'class-validator';
import { Goal, Level } from '../../common/enums';
import type { RoutinePrescription } from './prescription.engine';
import type { PrescriptionRules } from './prescription.rules';

export class PreviewRoutineDto {
  /** Ejercicios en el orden en que se harán */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsMongoId({ each: true })
  exerciseIds: string[];
}

/** Datos del perfil con los que se calculó una rutina */
export interface ProfileSnapshot {
  age: number;
  bmi: number;
  level: Level;
  goal: Goal;
  minutesPerSession: number;
}

export interface RoutinePreviewResponse extends RoutinePrescription {
  profile: ProfileSnapshot;
}

export interface RulesResponse {
  rules: PrescriptionRules;
  /** true si nadie las ha cambiado (son las de fábrica) */
  isDefault: boolean;
  updatedAt?: Date;
}
