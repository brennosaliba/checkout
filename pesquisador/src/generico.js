// Leitor para sites cujo layout eu não consegui conferir (Agoda, Priceline).
// Lê os cartões pelo texto, com plano B pelos links de hotel, e usa os dados
// estruturados da página do hotel. Mais tolerante, menos preciso.
const { limpar, valores, precoTotal, notaPertoDePalavra, qtdReviews, estrelas } = require('./texto');
const { dormir } = require('./navegador');

function criar({ nome, chave, urlBusca, cartao, hrefHotel, campoNome = [], seletoresReview = [], seletoresEndereco = [] }) {
  function lerCartao(c, noites) {
    const tudo = `${c.texto}\n${c.rotulos}`;
    const doCampo = campoNome.map((k) => limpar(c.campos[k])).find(Boolean);
    const titulo = doCampo || c.titulos.map(limpar).find((t) => t && t.length > 3 && !/^(galeria|fotos?|photo|image)/i.test(t)) || c.titulo;
    // Esses sites costumam mostrar a diária: sem rótulo de "total", trato como diária.
    let p = precoTotal(c.texto, noites);
    if (!p) { const v = valores(c.texto).pop(); if (v) p = { moeda: v.moeda, valor: v.valor * noites, estimado: true }; }
    return {
      site: nome, nome: titulo, url: c.link.split('?')[0], urlDatas: c.link, foto: c.foto,
      nota: notaPertoDePalavra(tudo), reviews: qtdReviews(tudo), estrelas: estrelas(c.rotulos), preco: p, regiao: '', distancia: '',
    };
  }

  async function buscarHoteis(nav, p, cfg) {
    const pagina = await nav.abrir(await urlBusca(nav, p, cfg));
    try {
      let cartoes = [];
      if (await nav.carregarLista(pagina, cartao, { maximo: p.maximo })) cartoes = await nav.extrair(pagina, cartao);
      if (!cartoes.length) cartoes = await nav.extrairPorLink(pagina, hrefHotel);
      const hoteis = cartoes.map((c) => lerCartao(c, p.noites)).filter((h) => h.nome && h.url);
      if (!hoteis.length) throw new Error(`nenhum hotel apareceu na tela (veja ${await nav.guardarTela(pagina, `${chave}-hoteis`)})`);
      return hoteis;
    } finally { await pagina.close().catch(() => {}); }
  }

  async function detalhar(nav, h) {
    const pagina = await nav.abrir(h.urlDatas || h.url);
    try {
      const ld = await nav.dadosHotel(pagina);
      await nav.rolar(pagina, 6);
      await dormir(Math.min(1500, nav.cfg.pausaMs));
      const sel = (lista) => (lista.length ? nav.textos(pagina, lista.join(', ')).catch(() => []) : []);
      const reviews = [...new Set([...ld.textos, ...(await sel([...seletoresReview, '[itemprop="reviewBody"]']))])].filter((t) => t.length > 15);
      const fotosPagina = await pagina.locator('img[src^="http"]').evaluateAll((e) => e.filter((x) => x.naturalWidth >= 400).map((x) => x.src).slice(0, 6)).catch(() => []);
      return {
        ...h, tipo: ld.tipo, endereco: ld.endereco || (await sel(seletoresEndereco))[0] || '', nota: h.nota ?? ld.nota, reviews: h.reviews ?? ld.reviews,
        estrelas: h.estrelas ?? ld.estrelas, subnotas: {}, comodidades: [], fotos: [...new Set([...ld.fotos, ...fotosPagina, h.foto])].filter(Boolean),
        textos: reviews.map((texto) => ({ texto, tom: null })),
      };
    } finally { await pagina.close().catch(() => {}); }
  }
  // estrelasIncertas: o filtro de estrelas do site não foi conferido, então só confio no hotel
  // quando as estrelas aparecem na página ou quando outro site confirma o mesmo hotel.
  return { nome, buscarHoteis, detalhar, lerCartao, estrelasIncertas: true };
}
module.exports = { criar };
