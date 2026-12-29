const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

function numero(nome, padrao) {
  const v = process.env[nome];
  if (!v) return padrao;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${nome} no .env precisa ser um número maior que zero (veio "${v}")`);
  return n;
}
const semBarra = (u) => u.replace(/\/+$/, '');

module.exports = {
  apiUrl: semBarra(process.env.LS_API_URL || 'http://127.0.0.1:40080'),
  sessao: (process.env.LS_SESSION || '').trim(),
  minEstrelas: numero('MIN_ESTRELAS', 4),
  minReviews: numero('MIN_REVIEWS', 300),
  notaMinEconomico: numero('NOTA_MIN_ECONOMICO', 8.5),
  sites: (process.env.SITES || 'booking,expedia,expediacom,hotels,agoda,priceline,skyscanner').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean),
  cotacoes: process.env.COTACOES || '',
  maxHoteis: numero('MAX_HOTEIS', 4),
  noites: numero('NOITES', 2),
  janelas: numero('JANELAS', 6),
  dias: numero('DIAS', 30),
  adultos: numero('ADULTOS', 1),
  moeda: process.env.MOEDA || 'BRL',
  bookingUrl: semBarra(process.env.BOOKING_URL || 'https://www.booking.com'),
  bookingVoosUrl: semBarra(process.env.BOOKING_VOOS_URL || 'https://flights.booking.com'),
  expediaUrl: semBarra(process.env.EXPEDIA_URL || 'https://www.expedia.com.br'),
  expediaComUrl: semBarra(process.env.EXPEDIA_COM_URL || 'https://www.expedia.com'),
  skyscannerUrl: semBarra(process.env.SKYSCANNER_URL || 'https://www.skyscanner.com.br'),
  diasVoo: numero('DIAS_VOO', 2),
  agodaUrl: semBarra(process.env.AGODA_URL || 'https://www.agoda.com'),
  pricelineUrl: semBarra(process.env.PRICELINE_URL || 'https://www.priceline.com'),
  hotelsUrl: semBarra(process.env.HOTELS_URL || 'https://www.hoteis.com'),
  pdfNavegador: process.env.PDF_NAVEGADOR || '',
  pausaMs: numero('PAUSA_MS', 3000),
  esperaMs: numero('ESPERA_MS', 30000),
  saida: process.env.PASTA_SAIDA || path.join(__dirname, '..', 'relatorios'),
};
