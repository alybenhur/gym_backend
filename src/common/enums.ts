export enum Role {
  CLIENT = 'CLIENT',
  RECEPTION = 'RECEPTION',
  ADMIN = 'ADMIN',
}

export enum UserStatus {
  ACTIVE = 'ACTIVE',
  BLOCKED = 'BLOCKED',
}

export enum Sex {
  MALE = 'M',
  FEMALE = 'F',
  OTHER = 'OTHER',
}

export enum Level {
  BEGINNER = 'BEGINNER',
  INTERMEDIATE = 'INTERMEDIATE',
  ADVANCED = 'ADVANCED',
}

export enum Goal {
  HYPERTROPHY = 'HYPERTROPHY',
  STRENGTH = 'STRENGTH',
  ENDURANCE = 'ENDURANCE',
  FAT_LOSS = 'FAT_LOSS',
  GENERAL_FITNESS = 'GENERAL_FITNESS',
}

export enum Injury {
  LOWER_BACK = 'LOWER_BACK',
  KNEE = 'KNEE',
  SHOULDER = 'SHOULDER',
  WRIST = 'WRIST',
  ELBOW = 'ELBOW',
  ANKLE = 'ANKLE',
  HIP = 'HIP',
  NECK = 'NECK',
}

/** Categorías del catálogo de ejercicios (por grupo muscular). */
export enum MuscleGroup {
  CHEST = 'CHEST',
  BACK = 'BACK',
  SHOULDERS = 'SHOULDERS',
  BICEPS = 'BICEPS',
  TRICEPS = 'TRICEPS',
  FOREARMS = 'FOREARMS',
  QUADRICEPS = 'QUADRICEPS',
  HAMSTRINGS = 'HAMSTRINGS',
  GLUTES = 'GLUTES',
  CALVES = 'CALVES',
  CORE = 'CORE',
  CARDIO = 'CARDIO',
}

export enum Equipment {
  BODYWEIGHT = 'BODYWEIGHT',
  BARBELL = 'BARBELL',
  DUMBBELL = 'DUMBBELL',
  KETTLEBELL = 'KETTLEBELL',
  MACHINE = 'MACHINE',
  CABLE = 'CABLE',
  BAND = 'BAND',
  BENCH = 'BENCH',
  PULL_UP_BAR = 'PULL_UP_BAR',
}

export enum Difficulty {
  BEGINNER = 'BEGINNER',
  INTERMEDIATE = 'INTERMEDIATE',
  ADVANCED = 'ADVANCED',
}

/** Si el ejercicio se cuenta por repeticiones o por tiempo. */
export enum ExerciseMode {
  REPS = 'REPS',
  TIME = 'TIME',
}

export enum ExerciseCategory {
  COMPOUND = 'COMPOUND',
  ISOLATION = 'ISOLATION',
  CARDIO = 'CARDIO',
  MOBILITY = 'MOBILITY',
}

/** Tipos de plan que vende el gimnasio. */
export enum PlanType {
  MONTHLY = 'MONTHLY',
  DAY_PASS = 'DAY_PASS',
  ENTRY_PACK = 'ENTRY_PACK',
}

export enum PaymentMethod {
  CASH = 'CASH',
  TRANSFER = 'TRANSFER',
  CARD = 'CARD',
}

export enum PaymentStatus {
  APPROVED = 'APPROVED',
  PENDING = 'PENDING',
  REJECTED = 'REJECTED',
}

/** Con qué se autorizó un ingreso al gimnasio. */
export enum CheckInSource {
  TRIAL = 'TRIAL',
  MONTHLY = 'MONTHLY',
  DAY_PASS = 'DAY_PASS',
  ENTRY_PACK = 'ENTRY_PACK',
}

export enum CheckInMethod {
  QR = 'QR',
  MANUAL = 'MANUAL',
}

/** Tipo de acceso por tiempo vigente (los paquetes de entradas van aparte). */
export enum AccessPlanType {
  TRIAL = 'TRIAL',
  MONTHLY = 'MONTHLY',
  DAY_PASS = 'DAY_PASS',
}
