// TEMPORAL (una vez): 20 ofertas «OTRA RONDA · LATA DE CERVEZA» en plazas y monumentos de Junín, una unidad cada una
const L = [
  [-34.5848221, -60.9493985, 'Plaza Ferrocarriles Argentinos'], [-34.5766785, -60.9463183, 'Plaza de Villa Belgrano'], [-34.5981528, -60.943774, 'Plaza 9 de Julio'], [-34.5872276, -60.9504553, 'Plaza Leandro N. Alem'],
  [-34.5939093, -60.946542, 'Plaza 25 de Mayo'], [-34.5881486, -60.9486361, 'Plaza Veteranos de Malvinas'], [-34.5914827, -60.9377004, 'Plaza Eusebio Marcilla'], [-34.570796, -60.9527345, 'Plaza Dr. Quattordio'],
  [-34.5884959, -60.94965, 'Plaza España'], [-34.5889224, -60.9505525, 'Plaza Italia'], [-34.5893911, -60.9517578, 'Plaza Árabe'], [-34.5878942, -60.9481747, 'Fuente del Milenio'],
  [-34.6643409, -61.01863, 'Monumento a Sandro'], [-34.6013121, -60.9374567, 'Parque Borchex'], [-34.656804, -61.0210683, 'Laguna de Gómez'], [-34.5996164, -60.9551532, 'Plaza Padre González'],
  [-34.5843186, -60.9570586, 'Plazoleta Barrio U.O.M.'], [-34.5711723, -60.9467203, 'Plaza Evita'], [-34.5929251, -60.9567709, 'Plaza de Los Trovadores'], [-34.5873867, -60.9526608, 'Plaza Delio Destefani'],
];
exports.crear = async (pool) => {
  const v = L.map((_, i) => `($${i * 2 + 1}::numeric,$${i * 2 + 2}::numeric)`).join(',');
  await pool.query(`WITH k AS (INSERT INTO app_config (clave, valor) VALUES ('ofertas_plazas_1', now()::text) ON CONFLICT (clave) DO NOTHING RETURNING 1)
    INSERT INTO caza_ofertas (sucursal_id, titulo, descuento, lat, lng, radio_m, ver_m, desde, hasta, cupo, rareza, coins, dias_uso, activa, creado_por)
    SELECT 1, 'LATA DE CERVEZA', 'OTRA RONDA', p.lat, p.lng, 50, 500, now(), now() + interval '7 days', 1, 'COMUN', 0, 1, TRUE, 1 FROM (VALUES ${v}) AS p(lat, lng) WHERE EXISTS (SELECT 1 FROM k)`, L.flatMap((x) => [x[0], x[1]]));
};
