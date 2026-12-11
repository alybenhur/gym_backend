import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  PORT: Joi.number().port().default(3000),
  /** En producción, 127.0.0.1: solo nginx llega al backend. */
  HOST: Joi.string().default('0.0.0.0'),
  MONGODB_URI: Joi.string()
    .uri({ scheme: ['mongodb', 'mongodb+srv'] })
    .required(),
  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_TTL_SECONDS: Joi.number().integer().positive().default(900),
  JWT_REFRESH_TTL_SECONDS: Joi.number()
    .integer()
    .positive()
    .default(60 * 60 * 24 * 30),
  CORS_ORIGINS: Joi.string().default('*'),
  ADMIN_EMAIL: Joi.string().email({ tlds: { allow: false } }),
  ADMIN_PASSWORD: Joi.string().min(10),
  GYM_TIMEZONE: Joi.string().default('America/Bogota'),
  TRIAL_DAYS: Joi.number().integer().min(0).max(60).default(5),
  CHECKIN_TOKEN_TTL_SECONDS: Joi.number()
    .integer()
    .min(15)
    .max(600)
    .default(60),
  /** Cargar el catálogo inicial de ejercicios al arrancar (solo lo que falte) */
  SEED_CATALOG: Joi.boolean().default(true),
  // Cloudinary (opcional: sin esto, la API funciona pero no sube animaciones).
  CLOUDINARY_CLOUD_NAME: Joi.string().allow(''),
  CLOUDINARY_API_KEY: Joi.string().allow(''),
  CLOUDINARY_API_SECRET: Joi.string().allow(''),
  CLOUDINARY_FOLDER: Joi.string()
    .pattern(/^[a-z0-9_-]+$/)
    .default('gym'),
});
