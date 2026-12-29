const fs = require('fs');
const path = require('path');
const pg = require('pg');
const { hashPassword } = require('./auth');

// DATE como texto 'YYYY-MM-DD' (evita corrimientos por zona horaria)
pg.types.setTypeParser(1082, (v) => v);
// NUMERIC como número (precios, costos y stock con decimales)
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('Falta la variable de entorno DATABASE_URL');
  process.exit(1);
}

// Render: la URL interna no usa SSL; la externa sí. PGSSL=true lo fuerza.
const needsSsl = process.env.PGSSL === 'true' || /render\.com/.test(connectionString);
const pool = new pg.Pool({
  connectionString,
  ssl: needsSsl ? { rejectUnauthorized: false } : false,
  max: 10,
  connectionTimeoutMillis: 15000,
});

const query = (text, params) => pool.query(text, params);

async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}

async function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  console.log('Actualizando estructura de la base…');
  // Si otra instancia bloquea una tabla, fallar en 20 s en vez de quedar colgado
  const client = await pool.connect();
  try {
    await client.query("SET lock_timeout = '20s'");
    await client.query(sql);
  } finally {
    client.release();
  }
  console.log('Estructura de la base OK');

  // Usuario ADMIN inicial si no hay ninguno
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM usuarios WHERE rol = 'ADMIN'");
  if (Number(rows[0].n) === 0) {
    const user = process.env.ADMIN_USER || 'admin';
    const pass = process.env.ADMIN_PASSWORD || 'admin123';
    await pool.query(
      `INSERT INTO usuarios (username, nombre, password_hash, rol)
       VALUES ($1, 'Administrador', $2, 'ADMIN') ON CONFLICT (username) DO NOTHING`,
      [user, hashPassword(pass)]
    );
    console.log(`Usuario ADMIN inicial creado: ${user}`);
    if (!process.env.ADMIN_PASSWORD) {
      console.warn('ATENCION: se usó la contraseña por defecto "admin123". Cambiala apenas ingreses.');
    }
  }

  // Copia de los maestros de la app anterior (una sola vez, si está ORIGEN_DATABASE_URL)
  await require('./copia_inicial').copiar(pool);
  await require('./canillas').sincronizarTodas(pool);
  // UNICA: las cervezas tiradas ahora salen de las canillas; se sacan los productos sueltos (quedan inactivos)
  const { rowCount: tiradas } = await pool.query("INSERT INTO app_config (clave, valor) VALUES ('cp_sin_tiradas', '1') ON CONFLICT (clave) DO NOTHING");
  if (tiradas) {
    const r = await pool.query(`UPDATE productos p SET activo = FALSE WHERE p.activo AND p.tipo = 'PRODUCTO' AND p.categoria = 'BEBIDAS / CERVEZAS EN CANILLA'
      AND p.id = ANY('{661,660,655,673,672,731,705,627,427,430,304,315,309,519,711,540,520,676,678,675,605,606,457,629,626,547,546,545,633,577}'::int[]) AND NOT EXISTS (SELECT 1 FROM canilla_productos c WHERE c.producto_id = p.id AND c.propio)`);
    console.log(`Cervezas tiradas desactivadas: ${r.rowCount}`);
  }
}

module.exports = { pool, query, tx, migrate };
