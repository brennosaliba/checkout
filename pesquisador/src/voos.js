// Lê cartões de voo dos dois sites a partir do texto visível.
const { limpar, preco, valores } = require('./texto');
const CIAS = ['LATAM', 'GOL', 'Azul', 'Avianca', 'Copa', 'American', 'Delta', 'United', 'TAP', 'Iberia', 'Air France', 'KLM', 'Lufthansa', 'Swiss', 'ITA', 'British Airways', 'Emirates', 'Qatar', 'Etihad', 'Turkish', 'EgyptAir', 'Egyptair', 'Ethiopian', 'Royal Air Maroc', 'Aerolineas', 'Aerolíneas', 'JetSMART', 'Sky Airline', 'Flybondi', 'Air Europa', 'Air Canada', 'Aeromexico', 'Nile Air', 'Air Cairo', 'flydubai', 'Saudia', 'Ryanair', 'easyJet'];

function lerVoo(item, site, url) {
  const t = limpar(`${item.texto}\n${item.rotulos || ''}`);
  const visivel = limpar(item.texto) || t;
  const horas = [...visivel.matchAll(/\b(\d{1,2}[:h]\d{2})\s*([ap]\.?m\.?)?/gi)].map((m) => m[0].trim());
  const campoPreco = Object.entries(item.campos).find(([k, v]) => /price/i.test(k) && valores(v).length);
  const p = preco(campoPreco ? campoPreco[1] : visivel);
  if (!p || horas.length < 2) return null;
  const paradas = t.match(/\b(\d+)\s*(?:paradas?|escalas?|conex\w+|stops?)\b/i);
  const direto = /\b(direto|sem escalas?|sem paradas?|nonstop|direct)\b/i.test(t);
  const duracao = t.match(/\b\d{1,2}\s*h(?:oras?|r)?\s*(?:e\s*)?(?:\d{1,2}\s*m(?:in)?)?/i);
  return {
    site, url, preco: p,
    saida: horas[0], chegada: horas[1],
    volta: horas.length >= 4 ? `${horas[2]} → ${horas[3]}` : null,
    paradas: direto ? 0 : paradas ? Number(paradas[1]) : null,
    duracao: duracao ? duracao[0].trim() : '',
    cia: CIAS.filter((c) => new RegExp(`(^|[^\\p{L}])${c}([^\\p{L}]|$)`, 'iu').test(t)).join(' + ') || 'não identificada',
  };
}

function melhoresVoos(voos, limite = 8) {
  const vistos = new Set();
  return voos
    .filter((v) => { const k = [v.site, v.cia, v.saida, v.chegada, v.volta, v.preco.valor].join('|'); return !vistos.has(k) && vistos.add(k); })
    .sort((a, b) => a.preco.valor - b.preco.valor || (a.paradas ?? 9) - (b.paradas ?? 9))
    .slice(0, limite);
}
module.exports = { lerVoo, melhoresVoos };
