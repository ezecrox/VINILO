// Cantidades de stock: hasta 3 decimales (0,05 LT, 1,250 KG). Acepta coma o punto; NaN si no es un número.
const r3 = (v) => Math.round((Number(v) + Number.EPSILON) * 1000) / 1000;
function toCant(v) {
  if (v === null || v === undefined || v === '') return NaN;
  const x = Number(typeof v === 'string' ? v.trim().replace(',', '.') : v);
  return Number.isFinite(x) ? r3(x) : NaN;
}
module.exports = { toCant, r3 };
