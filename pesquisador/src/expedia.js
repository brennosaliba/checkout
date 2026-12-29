// Expedia e Hotels.com usam a mesma plataforma, então o mesmo leitor serve para os dois.
const { limpar, precoTotal, nota, qtdReviews, estrelas } = require('./texto');
const { lerVoo } = require('./voos');
const { dormir } = require('./navegador');
const CARTAO = '[data-stid="lodging-card-responsive"]';
const VOO = '[data-test-id="offer-listing"]';

function criar(nome, chaveUrl, { voos = true } = {}) {
  function urlHoteis(p, cfg) {
    const q = new URLSearchParams({
      destination: p.cidade, startDate: p.entrada, endDate: p.saida, d1: p.entrada, d2: p.saida, adults: p.adultos, rooms: p.quartos, lodging: 'HOTEL', sort: 'RECOMMENDED',
    });
    for (const n of [10, 20, 30, 40, 50]) if (n >= (p.estrelas ?? cfg.minEstrelas) * 10) q.append('star', n);
    return `${cfg[chaveUrl]}/Hotel-Search?${q}`;
  }

  function lerCartao(c, noites) {
    const tudo = `${c.texto}\n${c.rotulos}\n${c.ocultos}`;
    // O primeiro h3 às vezes é da galeria de fotos.
    const titulo = c.titulos.map(limpar).find((t) => t && !/^(galeria|fotos?|photo|image|próxim|anterior)/i.test(t)) || c.titulo;
    return {
      site: nome, nome: titulo, url: c.link.split('?')[0], urlDatas: c.link, foto: c.foto,
      nota: nota(tudo), reviews: qtdReviews(tudo), estrelas: estrelas(`${c.rotulos}\n${c.ocultos}`), preco: precoTotal(c.texto, noites),
      regiao: '', distancia: '',
    };
  }

  async function buscarHoteis(nav, p, cfg) {
    const pagina = await nav.abrir(urlHoteis(p, cfg));
    try {
      if (!(await nav.carregarLista(pagina, CARTAO, { maximo: p.maximo, botaoMais: /mostrar mais|ver mais|show more/i }))) {
        throw new Error(`nenhum hotel apareceu na tela (veja ${await nav.guardarTela(pagina, `${chaveUrl}-hoteis`)})`);
      }
      return (await nav.extrair(pagina, CARTAO)).map((c) => lerCartao(c, p.noites)).filter((h) => h.nome && h.url);
    } finally { await pagina.close().catch(() => {}); }
  }

  async function detalhar(nav, h) {
    const pagina = await nav.abrir(h.urlDatas || h.url);
    try {
      const ld = await nav.dadosHotel(pagina);
      await nav.rolar(pagina, 4);
      const endereco = (await nav.textos(pagina, '[data-stid="content-hotel-address"]'))[0];
      const comodidades = (await nav.textos(pagina, '[data-stid="hotel-amenities-list"] li, [data-stid="sp-amenities-list"] li')).slice(0, 12);
      const fotosPagina = await pagina.locator('img[src*="/lodging/"]').evaluateAll((e) => e.map((x) => x.src)).catch(() => []);

      const botao = pagina.locator('[data-stid="reviews-link"]').first();
      if (await botao.isVisible().catch(() => false)) {
        await botao.click({ timeout: 5000 }).catch(() => {});
        await dormir(Math.min(3000, nav.cfg.pausaMs));
        for (let i = 0; i < 3; i++) {
          const mais = pagina.locator('button').filter({ hasText: /mais avaliações|mais comentários|more reviews/i }).last();
          if (!(await mais.isVisible().catch(() => false))) break;
          await mais.click({ timeout: 3000 }).catch(() => {});
          await dormir(Math.min(2000, nav.cfg.pausaMs));
        }
      }
      const subnotas = {};
      const corpo = limpar(await pagina.locator('body').innerText().catch(() => ''));
      for (const m of corpo.matchAll(/\b(10|\d[.,]\d)\/10\s+(Limpeza|Cleanliness|Equipe e serviço|Staff (?:&|and) service|Comodidades[^\n]*|Amenities|Condições[^\n]*|Property conditions[^\n]*|Localização|Location)/gi)) {
        subnotas[m[2].trim()] = Number(m[1].replace(',', '.'));
      }
      const reviews = (await nav.textos(pagina, '[itemprop="review"] [itemprop="description"]')).map((texto) => ({ texto, tom: null }));
      return {
        ...h, tipo: ld.tipo, endereco: endereco || ld.endereco || '', nota: h.nota ?? ld.nota, reviews: h.reviews ?? ld.reviews,
        estrelas: h.estrelas ?? ld.estrelas, subnotas, comodidades, fotos: [...new Set([...fotosPagina, ...ld.fotos, h.foto])].filter(Boolean), textos: reviews,
      };
    } finally { await pagina.close().catch(() => {}); }
  }

  function urlVoos(p, cfg) {
    // O site brasileiro usa dia/mês; os outros .com usam mês/dia.
    const data = (d) => { const [a, m, x] = d.split('-'); return /\.br$/.test(new URL(cfg[chaveUrl]).hostname) ? `${x}/${m}/${a}` : `${m}/${x}/${a}`; };
    const q = new URLSearchParams({
      mode: 'search', trip: p.volta ? 'roundtrip' : 'oneway', leg1: `from:${p.origem},to:${p.destino},departure:${data(p.ida)}TANYT`,
      ...(p.volta && { leg2: `from:${p.destino},to:${p.origem},departure:${data(p.volta)}TANYT` }),
      passengers: `adults:${p.adultos},infantinlap:N`, options: 'cabinclass:economy', sortType: 'price',
    });
    return `${cfg[chaveUrl]}/Flights-Search?${q}`;
  }
  async function buscarVoos(nav, p, cfg) {
    const url = urlVoos(p, cfg);
    const pagina = await nav.abrir(url);
    try {
      if (!(await nav.carregarLista(pagina, VOO, { maximo: 20 }))) throw new Error(`nenhum voo apareceu na tela (veja ${await nav.guardarTela(pagina, `${chaveUrl}-voos`)})`);
      return (await nav.extrair(pagina, VOO)).map((i) => lerVoo(i, nome, url)).filter(Boolean);
    } finally { await pagina.close().catch(() => {}); }
  }
  return { nome, buscarHoteis, detalhar, urlHoteis, urlVoos, lerCartao, ...(voos && { buscarVoos }) };
}
module.exports = { ...criar('Expedia BR', 'expediaUrl'), criar };
