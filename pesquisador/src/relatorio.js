const { chromium } = require('playwright-core');
const { pathToFileURL } = require('url');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (u, t) => (/^https?:/.test(u || '') ? `<a href="${esc(u)}">${esc(t)}</a>` : esc(t));
const data = (d) => d.split('-').reverse().join('/');
const dia = (d) => { const [a, m, x] = d.split('-').map(Number); return new Date(a, m - 1, x).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.,', ''); };
const periodo = (o) => `${dia(o.entrada)} a ${dia(o.saida)}`;
const n1 = (n) => (n == null ? 'sem dado' : n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const mil = (n) => n.toLocaleString('pt-BR');
const moeda = (p) => p.valor.toLocaleString('pt-BR', { style: 'currency', currency: p.moeda, maximumFractionDigits: 0 });
// "≈" = convertido de outra moeda; "*" = estimado a partir da diária.
const dinheiro = (p) => (p ? `${p.original ? '≈ ' : ''}${moeda(p)}${p.estimado ? '*' : ''}` : 'sem preço');
const comOriginal = (p) => (p?.original ? `${dinheiro(p)} <span class="leve">(${moeda(p.original)})</span>` : dinheiro(p));
const curto = (t, m = 320) => (t.length > m ? `${t.slice(0, m).replace(/\s\S*$/, '')}...` : t);
const estrelas = (h, p, cfg) => (h.estrelas ? `${String(h.estrelas).replace('.', ',')} estrelas` : `${p.estrelas ?? cfg.minEstrelas}+ estrelas (pelo filtro do site)`);
const em = (site) => (/^(Expedia|Agoda|Priceline)/.test(site) ? `na ${site}` : `no ${site}`);
const noites = (n) => `${n} noite${n > 1 ? 's' : ''}`;

const CSS = `
@page{size:A4;margin:14mm}*{box-sizing:border-box}
body{font:10.5pt/1.5 "Segoe UI",Helvetica,Arial,"DejaVu Sans",sans-serif;color:#1d2433;margin:0}
h1{font-size:22pt;margin:0 0 2mm}h2{font-size:16pt;margin:0 0 2mm;border-bottom:2px solid #14506e;padding-bottom:1mm}h3{font-size:14pt;margin:0}h4{font-size:10.5pt;margin:4mm 0 1mm;color:#14506e}
a{color:#14506e}.leve{color:#5b6475;font-size:9pt}
table{width:100%;border-collapse:collapse;margin:3mm 0;font-size:9.5pt}th,td{text-align:left;padding:1.8mm 2mm;border-bottom:1px solid #d8dde6;vertical-align:top}th{background:#eef3f6}tr{break-inside:avoid}
.bloco{break-before:page}.direto>.bloco:first-of-type{break-before:auto}.escolha{background:#e9f4ee;border-left:4px solid #2c7a51;padding:3mm 4mm;margin:3mm 0;break-inside:avoid}.escolha p{margin:0 0 2mm}.escolha p:last-child{margin:0}
.aviso{background:#fdf3df;padding:2mm 4mm;margin:3mm 0;font-size:9pt}
.hotel{break-before:page}.topo{display:flex;justify-content:space-between;gap:6mm}.pontos{font-size:18pt;font-weight:700;color:#2c7a51;white-space:nowrap}
.fotos{display:grid;grid-template-columns:2fr 1fr;grid-auto-rows:32mm;gap:2mm;margin:3mm 0}.fotos img{width:100%;height:100%;object-fit:cover;border-radius:2mm}.fotos img:first-child{grid-row:span 2}.fotos.uma{grid-template-columns:1fr}
.datas span{display:inline-block;border:1px solid #d8dde6;border-radius:2mm;padding:.8mm 2mm;margin:0 1.5mm 1.5mm 0;font-size:9pt}.datas .melhor{background:#e9f4ee;border-color:#2c7a51;font-weight:600}
blockquote{margin:1.5mm 0;padding:1mm 3mm;border-left:3px solid #c5ccd8;font-size:9.5pt;break-inside:avoid}.bom{border-color:#2c7a51}.ruim{border-color:#b8442f}`;

function citacoes(lista, limite = 4) {
  // Mostra elogio e crítica, não só o lado bom, na proporção em que aparecem.
  const bons = lista.filter((t) => t.tom >= 0 || t.tom == null);
  const ruins = lista.filter((t) => t.tom < 0);
  const prop = Math.round((limite * ruins.length) / (lista.length || 1));
  const nRuins = Math.min(ruins.length, Math.max(ruins.length ? 1 : 0, Math.min(prop, limite - Math.min(1, bons.length)), limite - bons.length));
  return [...bons.slice(0, limite - nRuins), ...ruins.slice(0, nRuins)]
    .map((t) => `<blockquote class="${t.tom > 0 ? 'bom' : t.tom < 0 ? 'ruim' : ''}">${esc(curto(t.texto))} <span class="leve">(${esc(t.site)})</span></blockquote>`).join('');
}

function ondeReservar(h) {
  const com = h.ofertas.filter((o) => o.preco);
  if (!com.length) return 'Nenhum site mostrou preço para as datas pesquisadas.';
  if (!h.maisBarato) return 'Os sites mostraram moedas diferentes, então não dá para comparar direto.';
  const m = h.maisBarato;
  const quando = `${dinheiro(m.preco)} ${em(m.site)}, de ${periodo(m)}`;
  if (com.length === 1) return `Só ${em(m.site).slice(1)} apareceu preço: ${quando}.`;
  // Diária sem impostos que parece mais barata: aviso, mas não trato como o melhor preço.
  const isca = m.preco.estimado ? null : com.filter((o) => o.preco.estimado && o.preco.valor < m.preco.valor).sort((a, b) => a.preco.valor - b.preco.valor)[0];
  const alerta = isca ? ` ${em(isca.site).replace(/^n/, 'N')} aparece ${dinheiro(isca.preco)}, mas é diária sem impostos: vale conferir o total lá.` : '';
  const segundo = com.filter((o) => o !== m && o !== isca && (m.preco.estimado || !o.preco.estimado)).sort((a, b) => a.preco.valor - b.preco.valor)[0];
  if (!segundo) return `O melhor preço é ${quando}.${alerta}`;
  const dif = segundo.preco.valor - m.preco.valor;
  return (dif < 1 ? `Mesmo preço ${em(m.site)} e ${em(segundo.site)}: ${quando}.` : `O melhor preço é ${quando}. ${em(segundo.site).replace(/^n/, 'N')} o mais barato sai ${moeda({ moeda: m.preco.moeda, valor: dif })} a mais.`) + alerta;
}

// O que os hóspedes dizem, em uma frase cada.
function sobreCafe(h) {
  const { pos, neg, nota } = h.cafe;
  if (nota == null) return 'Não achei comentários suficientes sobre o café da manhã para opinar.';
  if (nota >= 7) return `O café da manhã é bem elogiado: ${pos} de ${pos + neg} comentários que li falam bem.`;
  if (nota <= 4) return `O ponto fraco é o café da manhã: ${neg} de ${pos + neg} comentários que li reclamam.`;
  return `O café da manhã divide opiniões (${pos} elogios e ${neg} críticas nos comentários que li).`;
}
function sobreLocal(h) {
  const regiao = h.ofertas.map((o) => o.regiao).find(Boolean);
  const onde = regiao ? ` Fica em ${regiao}.` : '';
  if (h.local.nota == null) return onde.trim();
  if (h.local.nota >= 8.5) return `A localização é um ponto forte, com nota ${n1(h.local.nota)}.${onde}`;
  if (h.local.nota < 7.5) return `A localização não é o forte dele, com nota ${n1(h.local.nota)}.${onde}`;
  return `A localização é boa, com nota ${n1(h.local.nota)}.${onde}`;
}

// A recomendação, escrita como quem pesquisou e está contando o que achou.
function veredito(p) {
  const m = p.hoteis[0];
  const cinco = m.estrelas ? `, ${String(m.estrelas).replace('.', ',')} estrelas` : '';
  const partes = [`<p><b>Em ${esc(p.cidade)} eu ficaria no ${esc(m.nome)}</b>${cinco}. Ele tem nota ${n1(m.nota)} somando ${mil(m.reviews)} avaliações. ${esc(sobreCafe(m))} ${esc(sobreLocal(m))}</p>`];
  partes.push(`<p>${esc(ondeReservar(m))}</p>`);
  const extras = [];
  const outros = p.hoteis.slice(1);
  const barato = outros.filter((h) => h.maisBarato && m.maisBarato && h.maisBarato.preco.moeda === m.maisBarato.preco.moeda && h.maisBarato.preco.valor < m.maisBarato.preco.valor)
    .sort((a, b) => a.maisBarato.preco.valor - b.maisBarato.preco.valor)[0];
  if (barato) extras.push(`Se a ideia for gastar menos, o ${barato.nome} sai por ${dinheiro(barato.maisBarato.preco)} ${em(barato.maisBarato.site)} (${periodo(barato.maisBarato)}), com nota ${n1(barato.nota)}.`);
  const top = outros.filter((h) => h.nota > m.nota + 0.15).sort((a, b) => b.nota - a.nota)[0];
  if (top && top !== barato) extras.push(`Se quiser o mais bem avaliado, é o ${top.nome}, nota ${n1(top.nota)}${top.maisBarato ? `, a partir de ${dinheiro(top.maisBarato.preco)}` : ''}.`);
  if (extras.length) partes.push(`<p>${esc(extras.join(' '))}</p>`);
  return `<div class="escolha">${partes.join('')}</div>`;
}

const avisos = (l) => (l.length ? `<div class="aviso"><b>Atenção:</b><br>${l.map(esc).join('<br>')}</div>` : '');

function secaoHotel(h, i, p, cfg) {
  const endereco = h.ofertas.map((o) => o.endereco).find(Boolean);
  const mapa = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${h.nome} ${endereco || p.cidade}`)}`;
  const comod = [...new Set(h.ofertas.flatMap((o) => o.comodidades || []))].slice(0, 12);
  const menor = h.janelas?.length > 1 ? Math.min(...h.janelas.map((j) => j.preco.valor)) : null;
  return `<section class="hotel"><div class="topo"><div><h3>${i + 1}. ${esc(h.nome)}</h3><div>${estrelas(h, p, cfg)}</div>
<div>${esc(endereco || 'Endereço não encontrado')} (${link(mapa, 'ver no mapa')})</div></div><div class="pontos">${n1(h.pontos)}</div></div>
${h.fotos.length ? `<div class="fotos ${h.fotos.length === 1 ? 'uma' : ''}">${h.fotos.map((f) => `<img src="${esc(f)}">`).join('')}</div>` : '<p class="leve">Não consegui baixar fotos deste hotel.</p>'}
<table><tr><th>Site</th><th>Nota</th><th>Reviews</th><th>Melhor preço, ${noites(p.noites)}</th><th>Datas</th><th>Notas por categoria</th></tr>
${h.ofertas.map((o) => `<tr><td>${link(o.urlDatas || o.url, o.site)}${o.nome !== h.nome ? `<br><span class="leve">${esc(o.nome)}</span>` : ''}</td><td>${n1(o.nota)}</td><td>${mil(o.reviews)}</td><td>${h.maisBarato === o ? `<b>${comOriginal(o.preco)}</b>` : comOriginal(o.preco)}</td><td>${o.preco ? periodo(o) : ''}</td><td class="leve">${Object.entries(o.subnotas || {}).map(([k, v]) => `${esc(k)} ${n1(v)}`).join(', ') || 'sem dado'}</td></tr>`).join('')}</table>
<p>${esc(ondeReservar(h))}</p>
${menor != null ? `<h4>Preço por data (o menor entre os sites)</h4><div class="datas">${h.janelas.map((j) => `<span class="${j.preco.valor === menor ? 'melhor' : ''}">${periodo(j)}: ${dinheiro(j.preco)} <span class="leve">${esc(j.site)}</span></span>`).join('')}</div>` : ''}
<h4>Café da manhã</h4><p>${esc(sobreCafe(h))}</p>${citacoes(h.cafe.comentarios)}
<h4>Localização</h4><p>${esc(sobreLocal(h)) || 'Sem nota de localização.'}${h.ofertas[0].distancia ? ` Fica ${esc(h.ofertas[0].distancia)}.` : ''}</p>${citacoes(h.local.comentarios, 3)}
${h.outros.length ? `<h4>Outros comentários</h4>${citacoes(h.outros, 3)}` : ''}
${comod.length ? `<h4>Comodidades</h4><p>${comod.map(esc).join(', ')}</p>` : ''}</section>`;
}

function blocoHotel(p, cfg) {
  const desc = Object.entries(p.descartes).map(([k, v]) => `${v} por ${k}`).join(', ');
  const quando = p.flex
    ? `${noites(p.noites)} em qualquer data entre ${data(p.entrada)} e ${data(p.saida)}. Testei ${p.janelas.length} períodos: ${p.janelas.map(periodo).join('; ')}.`
    : `${data(p.entrada)} a ${data(p.saida)}, ${noites(p.noites)}.`;
  return `<div class="bloco"><h2>Hotéis em ${esc(p.cidade)}</h2><p>${quando} ${p.adultos} adulto(s), ${p.quartos} quarto(s).</p>${avisos(p.avisos)}
${p.hoteis.length ? `${veredito(p)}
<table><tr><th>#</th><th>Hotel</th><th>Pontos</th><th>Nota</th><th>Café</th><th>Local</th><th>Melhor preço</th><th>Onde</th><th>Datas</th><th>Sites</th></tr>
${p.hoteis.map((h, i) => { const o = h.maisBarato; return `<tr><td>${i + 1}</td><td>${esc(h.nome)}${h.estrelas ? ` <span class="leve">${String(h.estrelas).replace('.', ',')}★</span>` : ''}</td><td><b>${n1(h.pontos)}</b></td><td>${n1(h.nota)}</td><td>${n1(h.cafe.nota)}</td><td>${n1(h.local.nota)}</td><td><b>${o ? dinheiro(o.preco) : 'sem preço'}</b></td><td>${o ? esc(o.site) : ''}</td><td>${o ? periodo(o) : ''}</td><td>${h.ofertas.length}</td></tr>`; }).join('')}</table>
<p class="leve">Pontos: avaliação 40%, preço 30%, café 15%, localização 15%. Sem dado de café ou localização, vale a nota geral do hotel. A nota do café vem dos comentários lidos (precisa de pelo menos 3). Preço com * é a diária vezes as noites, porque o site não mostrou o total (na Agoda e na Priceline costuma vir sem impostos). Preço com ≈ foi convertido de outra moeda. Confira o valor final, com taxas, antes de reservar.</p>` : '<p>Nenhum hotel passou nos filtros.</p>'}
<p class="leve">Filtros: só hotéis, ${p.estrelas ?? cfg.minEstrelas}+ estrelas${(p.estrelas ?? cfg.minEstrelas) < 4 ? ` (abaixo de 4 estrelas só com nota ${n1(cfg.notaMinEconomico)} ou mais)` : ''}, mínimo de ${cfg.minReviews} reviews em cada site.${desc ? ` Anúncios descartados: ${desc}.` : ''}</p></div>${p.hoteis.map((h, i) => secaoHotel(h, i, p, cfg)).join('')}`;
}

const nomeMes = (m) => { const [a, x] = m.split('-').map(Number); return new Date(a, x - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); };

function blocoVoo(p) {
  const v = p.voos[0];
  const mesma = new Set(p.voos.map((x) => x.preco.moeda)).size === 1;
  const quando = p.flex ? `Qualquer data ${p.mes ? `em ${nomeMes(p.mes)}` : `entre ${data(p.inicio)} e ${data(p.fim)}`}, só ida` : `Ida ${data(p.ida)}${p.volta ? `, volta ${data(p.volta)}` : ''}`;
  const baratos = [...(p.calendario || [])].sort((a, b) => a.preco.valor - b.preco.valor).slice(0, 8).sort((a, b) => a.data.localeCompare(b.data));
  const menor = baratos.length ? Math.min(...baratos.map((d) => d.preco.valor)) : null;
  const linha = (x) => `<tr><td><b>${comOriginal(x.preco)}</b></td>${p.flex ? `<td>${dia(x.data)}</td>` : ''}<td>${link(x.url, x.site)}</td><td>${esc(x.cia)}</td><td>${esc(x.saida)} → ${esc(x.chegada)}</td>${p.volta ? `<td>${esc(x.volta || 'escolher no site')}</td>` : ''}<td>${esc(x.duracao)}</td><td>${x.paradas == null ? '?' : x.paradas || 'direto'}</td></tr>`;
  return `<div class="bloco"><h2>Voo ${p.origem} para ${p.destino}</h2><p>${quando}, ${p.adultos} adulto(s).</p>${avisos(p.avisos)}
${v && mesma ? `<div class="escolha"><p><b>O mais barato que achei sai por ${dinheiro(v.preco)} ${em(v.site)}</b>${p.flex ? `, ${dia(v.data)}` : ''}: ${esc(v.cia)}, ${esc(v.saida)} → ${esc(v.chegada)}${v.paradas === 0 ? ', direto' : v.paradas ? `, com ${v.paradas} parada(s)` : ''}.</p></div>` : ''}
${v && !mesma ? '<p>Os sites mostraram moedas diferentes, então a ordem não vale como comparação.</p>' : ''}
${baratos.length ? `<h4>Dias mais baratos do período (calendário do Skyscanner)</h4><div class="datas">${baratos.map((d) => `<span class="${d.preco.valor === menor ? 'melhor' : ''}">${dia(d.data)}: ${dinheiro(d.preco)}</span>`).join('')}</div><p class="leve">O calendário mostra o menor preço visto em cada dia e pode estar um pouco desatualizado. Nos ${p.datas.length} dia(s) mais barato(s) abri a busca completa nos sites, que é a tabela abaixo.</p>` : ''}
${v ? `<table><tr><th>Preço</th>${p.flex ? '<th>Data</th>' : ''}<th>Site</th><th>Companhia</th><th>Ida</th>${p.volta ? '<th>Volta</th>' : ''}<th>Duração</th><th>Paradas</th></tr>${p.voos.slice(0, 15).map(linha).join('')}</table>
<p class="leve">Preço como o site mostra na lista. Pode ser por pessoa e sem bagagem: confira antes de comprar.</p>` : '<p>Nenhum voo encontrado na busca completa.</p>'}</div>`;
}

// Primeira página: a escolha de cada cidade, lado a lado.
function resumo(resultados) {
  const hs = resultados.filter((r) => r.tipo === 'hotel');
  if (hs.length < 2) return '';
  return `<h4>Resumo: o que eu escolheria em cada cidade</h4><table><tr><th>Cidade</th><th>Hotel</th><th>Nota</th><th>Melhor preço</th><th>Site</th><th>Datas</th></tr>${hs.map((p) => {
    const m = p.hoteis[0];
    if (!m) return `<tr><td>${esc(p.cidade)}</td><td colspan="5">nada passou nos filtros ou a busca falhou</td></tr>`;
    const o = m.maisBarato;
    return `<tr><td>${esc(p.cidade)}</td><td><b>${esc(m.nome)}</b></td><td>${n1(m.nota)}</td><td>${o ? dinheiro(o.preco) : 'sem preço'}</td><td>${o ? esc(o.site) : ''}</td><td>${o ? periodo(o) : ''}</td></tr>`;
  }).join('')}</table>`;
}

function montarHtml(resultados, cfg, cambio = { taxas: {}, usadas: new Set() }) {
  const usadas = [...cambio.usadas].map((m) => `1 ${m} = ${cambio.taxas[m].toLocaleString('pt-BR', { style: 'currency', currency: cfg.moeda })}`);
  const nota = [usadas.length ? `Câmbio usado (${cambio.fonte}): ${usadas.join(', ')}. O cartão pode cobrar outra taxa e IOF.` : '', cambio.erro || ''].filter(Boolean).join(' ');
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Relatório de viagem</title><style>${CSS}</style><body class="${resumo(resultados) ? '' : 'direto'}"><h1>Relatório de viagem</h1><p class="leve">Pesquisado em ${esc(new Date().toLocaleString('pt-BR'))}. Preços mudam o tempo todo. ${esc(nota)}</p>${resumo(resultados)}${resultados.map((r) => (r.tipo === 'voo' ? blocoVoo(r) : blocoHotel(r, cfg))).join('')}</body></html>`;
}

// Usa o Edge ou o Chrome do computador, fora da sessão do Linken Sphere.
async function gerarPdf(html, pdf, cfg) {
  const opcoes = cfg.pdfNavegador ? [{ executablePath: cfg.pdfNavegador }] : [{ channel: 'msedge' }, { channel: 'chrome' }, {}];
  let erro;
  for (const o of opcoes) {
    let b;
    try { b = await chromium.launch({ headless: true, ...o }); } catch (e) { erro = e; continue; }
    try {
      const pg = await b.newPage();
      await pg.goto(pathToFileURL(html).href);
      await pg.pdf({ path: pdf, format: 'A4', printBackground: true, preferCSSPageSize: true });
      return;
    } finally { await b.close(); }
  }
  throw new Error(`Não achei Edge nem Chrome para gerar o PDF. O relatório está em ${html} (abra e imprima como PDF, ou preencha PDF_NAVEGADOR no .env). ${erro?.message.split('\n')[0] || ''}`);
}
module.exports = { montarHtml, gerarPdf };
