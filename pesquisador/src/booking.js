const { limpar, preco, valores, nota, qtdReviews, estrelas } = require('./texto');
const { lerVoo } = require('./voos');
const { dormir } = require('./navegador');
const CARTAO = '[data-testid="property-card"]';
const VOO = '[data-testid="searchresults_card"], [id^="flight-card-"]';

function urlHoteis(p, cfg) {
  const classes = [1, 2, 3, 4, 5].filter((n) => n >= (p.estrelas ?? cfg.minEstrelas)).map((n) => `class=${n}`);
  const q = new URLSearchParams({
    ss: p.cidade, checkin: p.entrada, checkout: p.saida, group_adults: p.adultos, no_rooms: p.quartos, group_children: 0,
    selected_currency: cfg.moeda, nflt: ['ht_id=204', ...classes].join(';'), // 204 = categoria "Hotéis"
  });
  return `${cfg.bookingUrl}/searchresults.pt-br.html?${q}`;
}

function lerCartao(c) {
  const f = c.campos;
  const rs = f['review-score'] || '';
  let p = preco(f['price-and-discounted-price'] || '');
  // "+ R$ 300 de impostos e taxas" vem fora do preço principal.
  const taxas = valores(f['taxes-and-charges'] || '').pop();
  if (p && taxas && taxas.moeda === p.moeda) p = { ...p, valor: p.valor + taxas.valor };
  return {
    site: 'Booking', nome: c.titulo || limpar(f.title), url: c.link.split('?')[0], urlDatas: c.link, foto: c.foto,
    nota: nota(rs), reviews: qtdReviews(rs), estrelas: estrelas(c.rotulos), preco: p,
    regiao: limpar(f['address-link'] || f.address), distancia: limpar(f.distance),
  };
}

async function buscarHoteis(nav, p, cfg) {
  const url = urlHoteis(p, cfg);
  const pagina = await nav.abrir(url);
  try {
    if (!(await nav.carregarLista(pagina, CARTAO, { maximo: p.maximo, botaoMais: /carregar mais|load more|mostrar mais resultados/i }))) {
      throw new Error(`nenhum hotel apareceu na tela (veja ${await nav.guardarTela(pagina, 'booking-hoteis')})`);
    }
    return (await nav.extrair(pagina, CARTAO)).map(lerCartao).filter((h) => h.nome && h.url);
  } finally { await pagina.close().catch(() => {}); }
}

async function detalhar(nav, h) {
  const pagina = await nav.abrir(h.urlDatas || h.url);
  try {
    const ld = await nav.dadosHotel(pagina);
    await nav.rolar(pagina, 4);
    const subnotas = {};
    for (const t of await nav.textos(pagina, '[data-testid="review-subscore"]')) {
      const m = t.replace(/\n/g, ' ').match(/^(.+?)\s+(10|\d[.,]\d)\b/);
      if (m) subnotas[m[1].trim()] = Number(m[2].replace(',', '.'));
    }
    const comodidades = (await nav.textos(pagina, '[data-testid="property-most-popular-facilities-wrapper"] li')).slice(0, 12);
    const fotosPagina = await pagina.locator('img[src*="/images/hotel/"]').evaluateAll((e) => e.map((x) => x.src)).catch(() => []);
    const reviews = (await nav.textos(pagina, '[data-testid="featuredreview-text"]')).map((texto) => ({ texto, tom: null }));

    const botao = pagina.locator('[data-testid="fr-read-all-reviews"], [data-testid="read-all-actionable"], #reviews-tab-trigger').first();
    if (await botao.isVisible().catch(() => false)) {
      await botao.click({ timeout: 5000 }).catch(() => {});
      const card = pagina.locator('[data-testid="review-card"]');
      await card.first().waitFor({ timeout: 10000 }).catch(() => {});
      for (let i = 0; i < 4 && (await card.count()); i++) {
        for (const r of await nav.extrair(pagina, '[data-testid="review-card"]')) {
          // O Booking separa o que agradou do que não agradou.
          const bom = limpar(r.campos['review-positive-text']);
          const ruim = limpar(r.campos['review-negative-text']);
          if (bom) reviews.push({ texto: bom, tom: 1 });
          if (ruim) reviews.push({ texto: ruim, tom: -1 });
        }
        const prox = pagina.locator('button[aria-label="Próxima página"], button[aria-label="Next page"]').last();
        if (!(await prox.isEnabled({ timeout: 1000 }).catch(() => false))) break;
        await prox.click({ timeout: 3000 }).catch(() => {});
        await dormir(Math.min(2000, nav.cfg.pausaMs));
      }
    }
    return {
      ...h, tipo: ld.tipo, endereco: ld.endereco || '', nota: h.nota ?? ld.nota, reviews: h.reviews ?? ld.reviews,
      estrelas: h.estrelas ?? ld.estrelas, subnotas, comodidades, fotos: [...new Set([...fotosPagina, ...ld.fotos, h.foto])].filter(Boolean), textos: reviews,
    };
  } finally { await pagina.close().catch(() => {}); }
}

function urlVoos(p, cfg) {
  const de = `${p.origem}.${p.origemCidade ? 'CITY' : 'AIRPORT'}`;
  const para = `${p.destino}.${p.destinoCidade ? 'CITY' : 'AIRPORT'}`;
  const q = new URLSearchParams({
    type: p.volta ? 'ROUNDTRIP' : 'ONEWAY', adults: p.adultos, cabinClass: 'ECONOMY', from: de, to: para,
    depart: p.ida, ...(p.volta && { return: p.volta }), sort: 'CHEAPEST', locale: 'pt-br', selected_currency: cfg.moeda,
  });
  return `${cfg.bookingVoosUrl}/flights/${de}-${para}/?${q}`;
}
async function buscarVoos(nav, p, cfg) {
  const url = urlVoos(p, cfg);
  const pagina = await nav.abrir(url);
  try {
    if (!(await nav.carregarLista(pagina, VOO, { maximo: 20 }))) throw new Error(`nenhum voo apareceu na tela (veja ${await nav.guardarTela(pagina, 'booking-voos')})`);
    return (await nav.extrair(pagina, VOO)).map((i) => lerVoo(i, 'Booking', url)).filter(Boolean);
  } finally { await pagina.close().catch(() => {}); }
}
module.exports = { nome: 'Booking', buscarHoteis, detalhar, buscarVoos, urlHoteis, urlVoos, lerCartao };
