/**
 * Sube la animación de un ejercicio a Cloudinary y la asocia en la base de datos.
 *
 * Uso (desde gym-api):
 *   npm run media:upload -- <slug-del-ejercicio> <archivo.mp4>
 *   npm run media:upload -- sentadilla-con-peso-corporal ../muestras/sentadilla-mpfb.mp4
 *
 * El video queda en <CLOUDINARY_FOLDER>/exercises/<slug> (si ya existía, se reemplaza).
 * Usa CLOUDINARY_* y MONGODB_URI del archivo .env.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');

function loadEnv() {
  const file = path.join(__dirname, '..', '.env');
  const env = fs.existsSync(file)
    ? Object.fromEntries(
        fs
          .readFileSync(file, 'utf8')
          .split(/\r?\n/)
          .filter((l) => l && !l.startsWith('#') && l.includes('='))
          .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
      )
    : {};
  return { ...env, ...process.env };
}

async function main() {
  const [slug, file] = process.argv.slice(2);
  if (!slug || !file) {
    console.error('Uso: npm run media:upload -- <slug-del-ejercicio> <archivo.mp4>');
    process.exit(1);
  }
  if (!fs.existsSync(file)) {
    console.error(`No existe el archivo: ${file}`);
    process.exit(1);
  }
  const env = loadEnv();
  const cloud = env.CLOUDINARY_CLOUD_NAME;
  const key = env.CLOUDINARY_API_KEY;
  const secret = env.CLOUDINARY_API_SECRET;
  if (!cloud || !key || !secret) {
    console.error('Faltan CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY o CLOUDINARY_API_SECRET en .env');
    process.exit(1);
  }

  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000, runtimeAdapters: { os } });
  const exercises = mongoose.connection.db.collection('exercises');
  const exercise = await exercises.findOne({ slug });
  if (!exercise) {
    console.error(`No existe un ejercicio con el slug "${slug}"`);
    await mongoose.disconnect();
    process.exit(1);
  }

  // Firma: parámetros ordenados alfabéticamente + secreto, en SHA-1.
  const folder = `${env.CLOUDINARY_FOLDER || 'gym'}/exercises`;
  const params = { folder, overwrite: 'true', public_id: slug, timestamp: String(Math.floor(Date.now() / 1000)) };
  const toSign = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
  const signature = crypto.createHash('sha1').update(toSign + secret).digest('hex');

  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.append(k, v);
  form.append('api_key', key);
  form.append('signature', signature);
  form.append('file', new Blob([fs.readFileSync(file)], { type: 'video/mp4' }), path.basename(file));

  console.log(`Subiendo ${path.basename(file)} (${(fs.statSync(file).size / 1024).toFixed(0)} KB)...`);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/video/upload`, {
    method: 'POST',
    body: form,
  });
  const body = await res.json();
  if (!res.ok) {
    console.error('Cloudinary rechazó la subida:', body.error?.message ?? res.status);
    await mongoose.disconnect();
    process.exit(1);
  }

  await exercises.updateOne(
    { _id: exercise._id },
    { $set: { animation: { publicId: body.public_id, durationSec: body.duration } } },
  );
  console.log(`Listo: "${exercise.name}" → ${body.public_id} (${body.duration?.toFixed?.(1)} s)`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
