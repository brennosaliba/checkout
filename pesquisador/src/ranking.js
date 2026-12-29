const { semAcento } = require('./entrada');
const { ehResidencia, sentimento, CAFE, LOCAL } = require('./texto');

// Motivo para descartar, ou null se o hotel passa.
function motivoDescarte(h, cfg) {
  if (ehResidencia(h.nome, h.tipo)) return 'residência';
  if (h.estrelas != null && h.estrelas < cfg.minEstrelas) return 'estrelas';
  if (h.reviews == null || h.reviews < cfg.minReviews) return 'poucos reviews';
  if (h.nota == null) return 'sem nota';
  return null;
}

function palavras(nome, cidade) {
  const fora = new Set(['hotel', 'hoteis', 'hotels', 'the', 'by', 'and', 'e', 'de', 'do', 'da', 'an', 'a', 'ihg', 'spa', ...semAcento(cidade.toLowerCase()).split(/\W+/)]);
  return new Set(semAcento(nome.toLowerCase()).split(/[^a-z0-9]+/).filter((p) => p && !fora.has(p)));
}
function semelhanca(a, b, cidade) {
  const [x, y] = [palavras(a, cidade), palavras(b, cidade)];
  const comum = [...x].filter((p) => y.has(p)).length;
  return comum / (x.size + y.size - comum || 1);
}

// Junta o mesmo hotel dos dois sites. Na dúvida deixa separado, para não comparar preço de hotéis diferentes.
function juntar(booking, expedia, cidade) {
  const pares = [];
  booking.forEach((b, i) => expedia.forEach((e, j) => {
    const s = semelhanca(b.nome, e.nome, cidade);
    if (s >= 0.75) pares.push([s, i, j]);
  }));
  pares.sort((a, b) => b[0] - a[0]);
  const [ub, ue, res] = [new Set(), new Set(), []];
  for (const [, i, j] of pares) {
    if (ub.has(i) || ue.has(j)) continue;
    ub.add(i); ue.add(j);
    res.push({ nome: booking[i].nome, ofertas: [booking[i], expedia[j]] });
  }
  booking.forEach((b, i) => ub.has(i) || res.push({ nome: b.nome, ofertas: [b] }));
  expedia.forEach((e, j) => ue.has(j) || res.push({ nome: e.nome, ofertas: [e] }));
  return res;
}

const SUB_LOCAL = /localiza|location/i;
function analisar(hotel) {
  const os = hotel.ofertas;
  // Cada site pesa pela quantidade de reviews, puxando para 7,5 quando são poucos.
  const total = os.reduce((s, o) => s + o.reviews, 0);
  const media = os.reduce((s, o) => s + o.nota * o.reviews, 0) / total;
  hotel.reviews = total;
  hotel.nota = media;
  hotel.notaAjustada = (media * total + 7.5 * 200) / (total + 200);
  hotel.estrelas = os.map((o) => o.estrelas).find((e) => e != null) ?? null;

  const vistos = new Set();
  const textos = os.flatMap((o) => (o.textos || []).map((t) => ({ ...t, site: o.site })))
    .filter((t) => t.texto.length > 15 && !vistos.has(t.texto) && vistos.add(t.texto));
  const sobre = (re) => textos.filter((t) => re.test(t.texto)).map((t) => ({ ...t, tom: t.tom ?? sentimento(t.texto, re) }));
  const cafe = sobre(CAFE);
  const pos = cafe.filter((t) => t.tom > 0).length;
  const neg = cafe.filter((t) => t.tom < 0).length;
  hotel.cafe = { comentarios: cafe, pos, neg, nota: pos + neg >= 3 ? ((pos + 1) / (pos + neg + 2)) * 10 : null };
  hotel.local = {
    comentarios: sobre(LOCAL).filter((t) => !CAFE.test(t.texto)),
    nota: os.flatMap((o) => Object.entries(o.subnotas || {})).find(([k]) => SUB_LOCAL.test(k))?.[1] ?? null,
  };
  hotel.outros = textos.filter((t) => !CAFE.test(t.texto) && !LOCAL.test(t.texto));

  const precos = os.filter((o) => o.preco);
  hotel.maisBarato = null;
  if (precos.length && precos.every((o) => o.preco.moeda === precos[0].preco.moeda)) {
    hotel.maisBarato = precos.reduce((a, b) => (b.preco.valor < a.preco.valor ? b : a));
  }
  return hotel;
}

// Nota final: avaliação 50%, café 20%, localização 20%, preço 10%. O que faltar sai da conta.
function classificar(hoteis) {
  const moedas = hoteis.filter((h) => h.maisBarato).map((h) => h.maisBarato.preco.moeda);
  const comparavel = new Set(moedas).size === 1;
  const vs = comparavel ? hoteis.filter((h) => h.maisBarato).map((h) => h.maisBarato.preco.valor) : [];
  const [min, max] = [Math.min(...vs), Math.max(...vs)];
  for (const h of hoteis) {
    const preco = comparavel && h.maisBarato ? (max > min ? 10 - (5 * (h.maisBarato.preco.valor - min)) / (max - min) : 10) : null;
    const partes = [[h.notaAjustada, 0.5], [h.cafe.nota, 0.2], [h.local.nota, 0.2], [preco, 0.1]].filter(([v]) => v != null);
    h.pontos = partes.reduce((s, [v, p]) => s + v * p, 0) / partes.reduce((s, [, p]) => s + p, 0);
  }
  return hoteis.sort((a, b) => b.pontos - a.pontos);
}
module.exports = { motivoDescarte, juntar, analisar, classificar, semelhanca };
