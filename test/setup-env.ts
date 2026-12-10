// Variables para las pruebas e2e. Tienen prioridad sobre el archivo .env.
// La base de datos de pruebas se borra en cada ejecución: debe terminar en _test.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI =
  process.env.MONGODB_URI_TEST ?? 'mongodb://127.0.0.1:27017/gym_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-with-at-least-32-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-with-at-least-32-chars';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'AdminTest1234';
// Cada prueba arma sus propios ejercicios; el catálogo real se prueba aparte.
process.env.SEED_CATALOG = 'false';
// Credenciales ficticias: las pruebas no suben nada a Cloudinary.
process.env.CLOUDINARY_CLOUD_NAME = 'gym-test';
process.env.CLOUDINARY_API_KEY = '123456789';
process.env.CLOUDINARY_API_SECRET = 'secreto-de-prueba';
process.env.CLOUDINARY_FOLDER = 'gymtest';
