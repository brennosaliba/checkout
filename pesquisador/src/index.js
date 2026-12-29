const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const cfg = require('./config');
const { lerEntrada } = require('./entrada');
const { Linken } = require('./linken');
const { Navegador } = require('./navegador');
const { Fila } = require('./fila');
const { motivoDescarte, juntar, analisar, classificar } = require('./ranking');
const { melhoresVoos } = require('./voos');
const { montarHtml, gerarPdf } = require('./relatorio');
const SITES = [require('./booking'), require('./expedia')];

async function pesquisarVoo(fila, p) {
  const tag = `[voo ${p.origem}-${p.destino}]`;
  const avisos = [];
  const porSite = await Promise.all(SITES.map((s) => fila.usar(async (nav) => {
    try {
      const r = await s.buscarVoos(nav, p, cfg);
      console.log(`${tag} ${s.nome}: ${r.length} voos`);
      if (!r.length) avisos.push(`${s.nome}: os voos apareceram, mas não consegui ler preço e horário.`);
      return melhoresVoos(r);
    } catch (e) { console.log(`${tag} ${s.nome}: falhou, ${e.message}`); avisos.push(`${s.nome}: ${e.message}`); return []; }
  })));
  return { ...p, voos: porSite.flat().sort((a, b) => a.preco.valor - b.preco.valor), avisos };
}

async function pesquisarHotel(fila, p) {
  const tag = `[hotéis ${p.cidade}]`;
  const [avisos, descartes, listas] = [[], {}, {}];
  const passa = (h) => {
    const m = motivoDescarte(h, cfg);
    if (m) descartes[m] = (descartes[m] || 0) + 1;
    return !m;
  };
  await Promise.all(SITES.map((s) => fila.usar(async (nav) => {
    listas[s.nome] = [];
    try {
      const r = await s.buscarHoteis(nav, p, cfg);
      listas[s.nome] = r.filter(passa);
      console.log(`${tag} ${s.nome}: ${r.length} hotéis, ${listas[s.nome].length} passaram no filtro`);
    } catch (e) { console.log(`${tag} ${s.nome}: falhou, ${e.message}`); avisos.push(`${s.nome}: ${e.message}`); }
  })));
  // Primeira peneira só com o que aparece na busca; depois entra em cada finalista.
  const finalistas = classificar(juntar(listas.Booking, listas.Expedia, p.cidade).map(analisar)).slice(0, cfg.maxHoteis);
  const prontos = await Promise.all(finalistas.map(async (h) => {
    const ofertas = (await Promise.all(h.ofertas.map((o) => fila.usar(async (nav) => {
      console.log(`${tag} abrindo ${o.nome} (${o.site})`);
      try {
        const d = await SITES.find((s) => s.nome === o.site).detalhar(nav, o);
        return passa(d) ? d : null;
      } catch (e) {
        avisos.push(`${o.site}, ${h.nome}: não consegui abrir a página do hotel (${e.message}). Usei só os dados da busca.`);
        return o;
      }
    })))).filter(Boolean);
    if (!ofertas.length) return null;
    const pronto = analisar({ nome: h.nome, ofertas });
    pronto.fotos = [];
    // Uma tentativa por foto, até conseguir 3.
    await fila.usar(async (nav) => {
      for (const url of ofertas.flatMap((o) => (o.fotos || [o.foto]).slice(0, 4)).filter(Boolean)) {
        if (pronto.fotos.length >= 3) break;
        const f = await nav.baixarFoto(url);
        if (f && !pronto.fotos.includes(f)) pronto.fotos.push(f);
      }
    });
    return pronto;
  }));
  return { ...p, hoteis: classificar(prontos.filter(Boolean)), avisos, descartes };
}

async function main() {
  const arquivo = path.resolve(process.argv[2] || path.join(__dirname, '..', 'viagens.txt'));
  const { pesquisas, erros } = lerEntrada(fs.readFileSync(arquivo, 'utf8'), { adultos: cfg.adultos });
  if (erros.length) throw new Error(`Corrija o arquivo ${arquivo}:\n${erros.join('\n')}`);
  if (!pesquisas.length) throw new Error(`Não tem nenhuma pesquisa em ${arquivo}`);

  const linken = new Linken(cfg.apiUrl);
  const sessoes = await linken.escolher(cfg.sessao);
  const abertas = [];
  const navegadores = [];
  let encerrando;
  const encerrar = () => (encerrando ||= (async () => {
    await Promise.all(navegadores.map((n) => n.close().catch(() => {})));
    await Promise.all(abertas.map((s) => linken.parar(s).catch((e) => console.log(`Aviso: não consegui fechar a sessão "${s.name}" (${e.message})`))));
  })());
  process.once('SIGINT', () => encerrar().finally(() => process.exit(130)));
  let resultados;
  try {
    const navs = [];
    for (const s of sessoes) {
      try {
        const porta = await linken.iniciar(s);
        abertas.push(s);
        const n = await chromium.connectOverCDP(await linken.esperarNavegador(porta));
        navegadores.push(n);
        navs.push(new Navegador(n.contexts()[0] || (await n.newContext()), cfg, s.name));
        console.log(`Sessão "${s.name}" aberta`);
      } catch (e) { console.log(`Sessão "${s.name}" ficou de fora: ${e.message}`); }
    }
    if (!navs.length) throw new Error('Nenhuma sessão abriu.');
    console.log(`Pesquisando com ${navs.length} sessão(ões) em paralelo\n`);
    const fila = new Fila(navs);
    resultados = await Promise.all(pesquisas.map((p) => (p.tipo === 'voo' ? pesquisarVoo : pesquisarHotel)(fila, p)));
  } finally { await encerrar(); }

  fs.mkdirSync(cfg.saida, { recursive: true });
  const base = path.join(cfg.saida, `relatorio-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`);
  fs.writeFileSync(`${base}.html`, montarHtml(resultados, cfg));
  await gerarPdf(`${base}.html`, `${base}.pdf`, cfg);
  console.log(`\nRelatório pronto: ${base}.pdf`);
  if (!resultados.some((r) => (r.hoteis || r.voos).length)) {
    console.log('Atenção: nenhuma pesquisa trouxe resultado. Os motivos estão no relatório.');
    process.exitCode = 1;
  }
}
main().catch((e) => { console.error(`\nErro: ${e.message}`); process.exitCode = 1; });
