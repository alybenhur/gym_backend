/**
 * Cambia la contraseña de un usuario y cierra todas sus sesiones.
 *
 * Uso (desde gym-api):
 *   npm run user:password -- <correo>
 * La contraseña nueva se pide por consola (oculta) o se toma de NEW_PASSWORD.
 * Usa MONGODB_URI del entorno o del archivo .env.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const argon2 = require('argon2');
const mongoose = require('mongoose');

function loadEnv() {
  const file = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l && !l.startsWith('#') && l.includes('='))
      .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
  );
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl._writeToOutput = (s) => rl.output.write(s.includes(question) ? s : '');
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

/** Misma regla que el registro: 8-72 caracteres, con letra y número. */
function validate(password) {
  if (password.length < 8 || password.length > 72) return 'Debe tener entre 8 y 72 caracteres';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Debe tener al menos una letra y un número';
  }
  return null;
}

async function main() {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email) {
    console.error('Uso: npm run user:password -- <correo>');
    process.exit(1);
  }
  const password = process.env.NEW_PASSWORD ?? (await askHidden('Nueva contraseña: '));
  const problem = validate(password);
  if (problem) {
    console.error(`Contraseña no válida: ${problem}`);
    process.exit(1);
  }

  const uri = process.env.MONGODB_URI || loadEnv().MONGODB_URI;
  if (!uri) {
    console.error('Falta MONGODB_URI (en el entorno o en .env)');
    process.exit(1);
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, runtimeAdapters: { os } });
  try {
    const result = await mongoose.connection.db.collection('users').updateOne(
      { email },
      { $set: { passwordHash: await argon2.hash(password), sessions: [], updatedAt: new Date() } },
    );
    if (result.matchedCount === 0) {
      console.error(`No existe un usuario con el correo ${email}`);
      process.exitCode = 1;
    } else {
      console.log(`Contraseña actualizada para ${email}; se cerraron sus sesiones abiertas.`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
