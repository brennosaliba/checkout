const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const cfg = require('./config');
const { lerEntrada, noitesEntre, somaDias } = require('./entrada');
const { Linken } = require('./linken');
const { Navegador } = require('./navegador');
const { Fila } = require('./fila');
const { motivoDescarte, juntar, analisar, classificar, precosPorJanela } = require('./ranking');
const { melhoresVoos } = require('./voos');
const { montarHtml, gerarPdf } = require('./relatorio');
const { sitesAtivos } = require('./sites');
const cotacoes = require('./cotacoes');
const TODOS = sitesAtivos(cfg);
const SITES = TODOS.filter((s) => s.buscarHoteis);
const SITES_VOO = TODOS.filter((s) => s.buscarVoos);
// Preenchido no começo: quanto vale cada moeda na moeda do relatório.
const cambio = { taxas: {}, usadas: new Set() };
const emReais = (preco) => cotacoes.converter(preco, cfg, cambio.taxas, cambio.usadas);

async function voosDoDia(fila, p, tag, avisos) {
  const porSite = await Promise.all(SITES_VOO.map((s) => fila.usar(async (nav) => {
    try {
      const r = await s.buscarVoos(nav, p, cfg);
      console.log(`${tag} ${s.nome} ${p.ida}: ${r.length} voos`);
      if (!r.length) avisos.push(`${s.nome}, ${p.ida}: os voos apareceram, mas não consegui ler preço e horário.`);
      return melhoresVoos(r.map((v) => ({ ...v, data: p.ida, preco: emReais(v.preco) })), 5);
    } catch (e) { console.log(`${tag} ${s.nome} ${p.ida}: falhou, ${e.message}`); avisos.push(`${s.nome}, ${p.ida}: ${e.message}`); return []; }
  })));
  return porSite.flat();
}

async function pesquisarVoo(fila, p) {
  const tag = `[voo ${p.origem}-${p.destino}]`;
  const avisos = [];
  let calendario = [];
  let datas = [p.ida];
  if (p.flex) {
    // Qualquer data: o calendário do Skyscanner diz os dias mais baratos; neles comparo os sites.
    const sky = SITES_VOO.find((s) => s.calendario);
    if (sky) {
      try {
        calendario = (await fila.usar((nav) => sky.calendario(nav, p, cfg))).map((d) => ({ ...d, preco: emReais(d.preco) }));
        console.log(`${tag} calendário do Skyscanner: ${calendario.length} dias com preço`);
      } catch (e) { console.log(`${tag} calendário: falhou, ${e.message}`); avisos.push(`Calendário do Skyscanner: ${e.message}`); }
    }
    if (calendario.length) {
      datas = [...calendario].sort((a, b) => a.preco.valor - b.preco.valor).slice(0, cfg.diasVoo).map((d) => d.data);
    } else {
      // Sem calendário: datas espalhadas pelo período.
      const total = noitesEntre(p.inicio, p.fim);
      const n = Math.min(4, total + 1);
      datas = [...new Set(Array.from({ length: n }, (_, i) => somaDias(p.inicio, n === 1 ? 0 : Math.round((i * total) / (n - 1)))))];
      avisos.push(`Sem o calendário, pesquisei só ${datas.length} datas espalhadas pelo período. Pode haver dia mais barato.`);
    }
  }
  const voos = (await Promise.all(datas.map((ida) => voosDoDia(fila, { ...p, ida }, tag, avisos)))).flat();
  return { ...p, calendario, datas, voos: voos.sort((a, b) => a.preco.valor - b.preco.valor), avisos };
}

// Fica com a data mais barata de cada hotel entre as janelas pesquisadas.
function melhorData(h, p) {
  const mesma = h.precos.filter((x) => x.preco.moeda === h.precos[0].preco.moeda);
  const m = mesma.reduce((a, b) => (b.preco.valor < a.preco.valor ? b : a), mesma[0]);
  return m ? { ...h, preco: m.preco, entrada: m.entrada, saida: m.saida, urlDatas: m.urlDatas } : { ...h, entrada: p.janelas[0].entrada, saida: p.janelas[0].saida };
}

async function pesquisarHotel(fila, p) {
  const tag = `[hotéis ${p.cidade}]`;
  const [avisos, descartes, contados] = [[], {}, new Set()];
  const passa = (h) => {
    const m = motivoDescarte(h, cfg, p.estrelas ?? cfg.minEstrelas);
    if (m && !contados.has(h.site + h.url)) { contados.add(h.site + h.url); descartes[m] = (descartes[m] || 0) + 1; }
    return !m;
  };
  // Uma busca por site e por janela de datas: cada lista já traz o preço de todos os hotéis.
  const porSite = new Map(SITES.map((s) => [s.nome, new Map()]));
  const falhas = new Map(SITES.map((s) => [s.nome, []]));
  await Promise.all(SITES.flatMap((s) => p.janelas.map((j) => fila.usar(async (nav) => {
    try {
      const r = await s.buscarHoteis(nav, { ...p, ...j, maximo: p.flex ? 30 : 60 }, cfg);
      const mapa = porSite.get(s.nome);
      for (const h of r) {
        const atual = mapa.get(h.url) || { ...h, preco: null, precos: [] };
        if (h.preco) atual.precos.push({ ...j, preco: emReais(h.preco), urlDatas: h.urlDatas });
        for (const k of ['nota', 'reviews', 'estrelas', 'foto']) atual[k] ??= h[k];
        mapa.set(h.url, atual);
      }
      console.log(`${tag} ${s.nome} ${j.entrada}: ${r.length} hotéis`);
    } catch (e) { console.log(`${tag} ${s.nome} ${j.entrada}: falhou, ${e.message}`); falhas.get(s.nome).push(e.message); }
  }))));
  for (const [site, f] of falhas) {
    if (f.length === p.janelas.length) avisos.push(`${site}: ${f[0]}`);
    else if (f.length) avisos.push(`${site}: ${f.length} de ${p.janelas.length} datas não carregaram (${f[0]}).`);
  }
  const listas = SITES.map((s) => [...porSite.get(s.nome).values()].map((h) => melhorData(h, p)).filter(passa));

  // Primeira peneira só com o que aparece na busca; depois entra em cada finalista.
  // Site sem filtro de estrelas conferido: o hotel só fica se as estrelas apareceram
  // ou se outro site confirma que é o mesmo hotel.
  const incerto = (o) => o.estrelas == null && SITES.find((s) => s.nome === o.site).estrelasIncertas;
  const grupos = juntar(listas, p.cidade).filter((g) => {
    const fica = g.ofertas.some((o) => !incerto(o));
    if (!fica) descartes['estrelas não confirmadas'] = (descartes['estrelas não confirmadas'] || 0) + g.ofertas.length;
    return fica;
  });
  const finalistas = classificar(grupos.map(analisar)).slice(0, cfg.maxHoteis);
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
    pronto.janelas = precosPorJanela(pronto);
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
  const { pesquisas, erros } = lerEntrada(fs.readFileSync(arquivo, 'utf8'), cfg);
  if (erros.length) throw new Error(`Corrija o arquivo ${arquivo}:\n${erros.join('\n')}`);
  if (!pesquisas.length) throw new Error(`Não tem nenhuma pesquisa em ${arquivo}`);

  const c = await cotacoes.carregar(cfg);
  Object.assign(cambio, c);
  if (c.erro) console.log(`Aviso: ${c.erro}\n`);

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
    const buscas = pesquisas.reduce((t, p) => t + (p.tipo === 'voo' ? SITES_VOO.length * (p.flex ? cfg.diasVoo : 1) + (p.flex ? 1 : 0) : p.janelas.length * SITES.length), 0);
    console.log(`${pesquisas.length} pesquisa(s), cerca de ${buscas} buscas mais as páginas dos hotéis finalistas, em ${navs.length} sessão(ões)\n`);
    const fila = new Fila(navs);
    resultados = await Promise.all(pesquisas.map((p) => (p.tipo === 'voo' ? pesquisarVoo : pesquisarHotel)(fila, p)));
  } finally { await encerrar(); }

  fs.mkdirSync(cfg.saida, { recursive: true });
  const base = path.join(cfg.saida, `relatorio-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`);
  fs.writeFileSync(`${base}.html`, montarHtml(resultados, cfg, cambio));
  await gerarPdf(`${base}.html`, `${base}.pdf`, cfg);
  console.log(`\nRelatório pronto: ${base}.pdf`);
  if (!resultados.some((r) => (r.hoteis || r.voos).length)) {
    console.log('Atenção: nenhuma pesquisa trouxe resultado. Os motivos estão no relatório.');
    process.exitCode = 1;
  }
}
main().catch((e) => { console.error(`\nErro: ${e.message}`); process.exitCode = 1; });
