const { semAcento } = require('./entrada');
const { ehResidencia, sentimento, CAFE, LOCAL } = require('./texto');

// Motivo para descartar, ou null se o hotel passa.
function motivoDescarte(h, cfg, minEstrelas = cfg.minEstrelas) {
  if (ehResidencia(h.nome, h.tipo)) return 'residência';
  if (h.estrelas != null && h.estrelas < minEstrelas) return 'estrelas';
  if (h.reviews == null || h.reviews < cfg.minReviews) return 'poucos reviews';
  if (h.nota == null) return 'sem nota';
  // Hotel de menos de 4 estrelas só entra se os hóspedes avaliarem muito bem.
  if (h.estrelas != null && h.estrelas < 4 && h.nota < cfg.notaMinEconomico) return 'nota baixa para menos de 4 estrelas';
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

// Junta o mesmo hotel entre os sites (uma lista por site). Na dúvida deixa separado,
// para não comparar preço de hotéis diferentes.
function juntar(listas, cidade) {
  const grupos = [];
  for (const lista of listas) {
    const pares = [];
    grupos.forEach((g, i) => lista.forEach((o, j) => {
      const s = Math.max(...g.ofertas.map((x) => semelhanca(x.nome, o.nome, cidade)));
      if (s >= 0.75) pares.push([s, i, j]);
    }));
    pares.sort((a, b) => b[0] - a[0]);
    const [ug, uo] = [new Set(), new Set()];
    for (const [, i, j] of pares) {
      if (ug.has(i) || uo.has(j)) continue;
      ug.add(i); uo.add(j);
      grupos[i].ofertas.push(lista[j]);
    }
    lista.forEach((o, j) => uo.has(j) || grupos.push({ nome: o.nome, ofertas: [o] }));
  }
  return grupos;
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
    // Total de verdade ganha de preço estimado (diária sem impostos), que só vale se não houver outro.
    const exatos = precos.filter((o) => !o.preco.estimado);
    hotel.maisBarato = (exatos.length ? exatos : precos).reduce((a, b) => (b.preco.valor < a.preco.valor ? b : a));
  }
  return hotel;
}

// Nota final: avaliação 40%, preço 30%, café 15%, localização 15%.
// Sem dado de café ou localização vale a nota geral do hotel, para que a falta de dado não vire vantagem.
function classificar(hoteis) {
  const moedas = hoteis.filter((h) => h.maisBarato).map((h) => h.maisBarato.preco.moeda);
  const comparavel = new Set(moedas).size === 1;
  const vs = comparavel ? hoteis.filter((h) => h.maisBarato).map((h) => h.maisBarato.preco.valor) : [];
  const [min, max] = [Math.min(...vs), Math.max(...vs)];
  for (const h of hoteis) {
    const preco = comparavel && h.maisBarato ? (max > min ? 10 - (5 * (h.maisBarato.preco.valor - min)) / (max - min) : 10) : null;
    const partes = [[h.notaAjustada, 0.4], [preco, 0.3], [h.cafe.nota ?? h.notaAjustada, 0.15], [h.local.nota ?? h.notaAjustada, 0.15]].filter(([v]) => v != null);
    h.pontos = partes.reduce((s, [v, p]) => s + v * p, 0) / partes.reduce((s, [, p]) => s + p, 0);
  }
  return hoteis.sort((a, b) => b.pontos - a.pontos);
}

// Para cada janela de datas, o menor preço do hotel entre os sites.
function precosPorJanela(hotel) {
  const mapa = new Map();
  for (const o of hotel.ofertas) {
    for (const j of o.precos || []) {
      const atual = mapa.get(j.entrada);
      if (atual && atual.preco.moeda !== j.preco.moeda) continue;
      // Total de verdade ganha de diária estimada; entre iguais, o menor.
      const melhor = !atual || (!!atual.preco.estimado === !!j.preco.estimado ? j.preco.valor < atual.preco.valor : !j.preco.estimado);
      if (melhor) mapa.set(j.entrada, { ...j, site: o.site });
    }
  }
  return [...mapa.values()].sort((a, b) => a.entrada.localeCompare(b.entrada));
}
module.exports = { motivoDescarte, juntar, analisar, classificar, precosPorJanela, semelhanca };
