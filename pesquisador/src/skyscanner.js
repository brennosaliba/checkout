// Skyscanner: só voos. Tem a visão do mês inteiro, que mostra o menor preço de cada dia.
// Layout não conferido: a leitura é pelo texto, com tela salva em relatorios/debug se falhar.
const { limpar, valores } = require('./texto');
const { lerVoo } = require('./voos');
const { dormir } = require('./navegador');
const VOO = '[class*="FlightsTicket_container"], [data-testid*="ticket"], [class*="FlightsTicket"] a';
const aamm = (mes) => mes.slice(2, 4) + mes.slice(5, 7);
const aammdd = (d) => d.slice(2).replace(/-/g, '');
const extras = (p, cfg) => new URLSearchParams({ adultsv2: p.adultos, cabinclass: 'economy', rtn: p.volta ? 1 : 0, preferdirects: 'false', currency: cfg.moeda });
const rota = (p, cfg) => `${cfg.skyscannerUrl}/transport/flights/${p.sky[0]}/${p.sky[1]}`;

function urlMes(p, cfg, mes) {
  const q = extras(p, cfg);
  q.set('oym', aamm(mes));
  q.set('selectedoday', '01');
  return `${rota(p, cfg)}/?${q}`;
}
function urlVoos(p, cfg) {
  return `${rota(p, cfg)}/${aammdd(p.ida)}/${p.volta ? `${aammdd(p.volta)}/` : ''}?${extras(p, cfg)}`;
}

// Cada dia do calendário é um botão com o número do dia e o preço.
function lerDia(item, mes) {
  const t = limpar(`${item.texto}\n${item.rotulo}`);
  const dia = limpar(item.texto).match(/^(\d{1,2})\b/) || limpar(item.rotulo).match(/\b(\d{1,2})\b/);
  const v = valores(t)[0];
  if (!dia || !v || Number(dia[1]) < 1 || Number(dia[1]) > 31) return null;
  return { data: `${mes}-${String(dia[1]).padStart(2, '0')}`, preco: { moeda: v.moeda, valor: v.valor } };
}

// Menor preço de cada dia do período. Passa pelos meses que o período cobre.
async function calendario(nav, p, cfg) {
  const meses = [...new Set([p.inicio.slice(0, 7), p.fim.slice(0, 7)])];
  const dias = new Map();
  for (const mes of meses) {
    const pagina = await nav.abrir(urlMes(p, cfg, mes));
    try {
      await pagina.locator('button').filter({ hasText: /(R\$|US\$|\$|€|£)\s*\d/ }).first().waitFor({ timeout: nav.cfg.esperaMs }).catch(() => {});
      await nav.verificacaoHumana(pagina);
      await dormir(Math.min(2500, nav.cfg.pausaMs));
      const itens = await pagina.locator('button, [role="button"], td').evaluateAll((els) => els
        .map((e) => ({ texto: e.innerText || '', rotulo: e.getAttribute('aria-label') || '' }))
        .filter((x) => x.texto.length < 60 && /\d/.test(x.texto) && /(R\$|US\$|\$|€|£)\s*\d/.test(`${x.texto} ${x.rotulo}`)));
      for (const d of itens.map((i) => lerDia(i, mes)).filter(Boolean)) {
        if (d.data >= p.inicio && d.data <= p.fim && !(dias.get(d.data)?.preco.valor <= d.preco.valor)) dias.set(d.data, d);
      }
      if (!dias.size) throw new Error(`o calendário de preços não apareceu (veja ${await nav.guardarTela(pagina, 'skyscanner-mes')})`);
    } finally { await pagina.close().catch(() => {}); }
  }
  return [...dias.values()].sort((a, b) => a.data.localeCompare(b.data));
}

async function buscarVoos(nav, p, cfg) {
  const url = urlVoos(p, cfg);
  const pagina = await nav.abrir(url);
  try {
    if (!(await nav.carregarLista(pagina, VOO, { maximo: 20 }))) throw new Error(`nenhum voo apareceu na tela (veja ${await nav.guardarTela(pagina, 'skyscanner-voos')})`);
    return (await nav.extrair(pagina, VOO)).map((i) => lerVoo(i, 'Skyscanner', url)).filter(Boolean);
  } finally { await pagina.close().catch(() => {}); }
}
module.exports = { nome: 'Skyscanner', buscarVoos, calendario, urlVoos, urlMes, lerDia };
