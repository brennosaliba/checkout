const { chromium } = require('playwright-core');
const { pathToFileURL } = require('url');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (u, t) => (/^https?:/.test(u || '') ? `<a href="${esc(u)}">${esc(t)}</a>` : esc(t));
const data = (d) => d.split('-').reverse().join('/');
const n1 = (n) => (n == null ? 'sem dado' : n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const dinheiro = (p) => (p ? p.valor.toLocaleString('pt-BR', { style: 'currency', currency: p.moeda, maximumFractionDigits: 0 }) + (p.estimado ? '*' : '') : 'sem preço');
const curto = (t, m = 320) => (t.length > m ? `${t.slice(0, m).replace(/\s\S*$/, '')}...` : t);
const estrelas = (h, cfg) => (h.estrelas ? `${String(h.estrelas).replace('.', ',')} estrelas` : `${cfg.minEstrelas}+ estrelas (pelo filtro do site)`);

const CSS = `
@page{size:A4;margin:14mm}*{box-sizing:border-box}
body{font:10.5pt/1.45 "Segoe UI",Helvetica,Arial,"DejaVu Sans",sans-serif;color:#1d2433;margin:0}
h1{font-size:22pt;margin:0 0 2mm}h2{font-size:16pt;margin:8mm 0 2mm;border-bottom:2px solid #14506e;padding-bottom:1mm}h3{font-size:14pt;margin:0}h4{font-size:10.5pt;margin:4mm 0 1mm;color:#14506e}
a{color:#14506e}.leve{color:#5b6475;font-size:9pt}
table{width:100%;border-collapse:collapse;margin:3mm 0;font-size:9.5pt}th,td{text-align:left;padding:1.8mm 2mm;border-bottom:1px solid #d8dde6;vertical-align:top}th{background:#eef3f6}tr{break-inside:avoid}
.escolha{background:#e9f4ee;border-left:4px solid #2c7a51;padding:3mm 4mm;margin:3mm 0;break-inside:avoid}.aviso{background:#fdf3df;padding:2mm 4mm;margin:3mm 0;font-size:9pt}
.hotel{break-before:page}.topo{display:flex;justify-content:space-between;gap:6mm}.pontos{font-size:18pt;font-weight:700;color:#2c7a51;white-space:nowrap}
.fotos{display:grid;grid-template-columns:2fr 1fr;grid-auto-rows:32mm;gap:2mm;margin:3mm 0}.fotos img{width:100%;height:100%;object-fit:cover;border-radius:2mm}.fotos img:first-child{grid-row:span 2}.fotos.uma{grid-template-columns:1fr}
blockquote{margin:1.5mm 0;padding:1mm 3mm;border-left:3px solid #c5ccd8;font-size:9.5pt;break-inside:avoid}.bom{border-color:#2c7a51}.ruim{border-color:#b8442f}`;

function citacoes(lista, limite = 4) {
  // Mostra elogio e crítica, não só o lado bom.
  const bons = lista.filter((t) => t.tom >= 0 || t.tom == null);
  const ruins = lista.filter((t) => t.tom < 0);
  // Na mesma proporção em que aparecem, com pelo menos um de cada lado.
  const prop = Math.round((limite * ruins.length) / (lista.length || 1));
  const nRuins = Math.min(ruins.length, Math.max(ruins.length ? 1 : 0, Math.min(prop, limite - Math.min(1, bons.length)), limite - bons.length));
  return [...bons.slice(0, limite - nRuins), ...ruins.slice(0, nRuins)]
    .map((t) => `<blockquote class="${t.tom > 0 ? 'bom' : t.tom < 0 ? 'ruim' : ''}">${esc(curto(t.texto))} <span class="leve">(${esc(t.site)})</span></blockquote>`).join('');
}
function ondeReservar(h) {
  const com = h.ofertas.filter((o) => o.preco);
  if (!com.length) return 'Nenhum dos sites mostrou preço para essas datas.';
  if (h.ofertas.length === 1) return `Só apareceu no ${h.ofertas[0].site}, por ${dinheiro(com[0].preco)}.`;
  if (com.length === 1) return `Só o ${com[0].site} mostrou preço: ${dinheiro(com[0].preco)}.`;
  if (!h.maisBarato) return 'Os sites mostraram moedas diferentes, então não dá para comparar direto.';
  const outro = com.find((o) => o !== h.maisBarato);
  const dif = outro.preco.valor - h.maisBarato.preco.valor;
  return dif < 1 ? 'Mesmo preço nos dois sites.' : `${h.maisBarato.site} sai ${dinheiro({ moeda: outro.preco.moeda, valor: dif })} mais barato que ${outro.site}.`;
}
const avisos = (l) => (l.length ? `<div class="aviso"><b>Atenção:</b><br>${l.map(esc).join('<br>')}</div>` : '');

function secaoHotel(h, i, p, cfg) {
  const endereco = h.ofertas.map((o) => o.endereco).find(Boolean);
  const o1 = h.ofertas[0];
  const mapa = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${h.nome} ${endereco || p.cidade}`)}`;
  const comod = [...new Set(h.ofertas.flatMap((o) => o.comodidades || []))].slice(0, 12);
  return `<section class="hotel"><div class="topo"><div><h3>${i + 1}. ${esc(h.nome)}</h3><div>${estrelas(h, cfg)}</div>
<div>${esc(endereco || 'Endereço não encontrado')} (${link(mapa, 'ver no mapa')})</div></div><div class="pontos">${n1(h.pontos)}</div></div>
${h.fotos.length ? `<div class="fotos ${h.fotos.length === 1 ? 'uma' : ''}">${h.fotos.map((f) => `<img src="${esc(f)}">`).join('')}</div>` : '<p class="leve">Não consegui baixar fotos deste hotel.</p>'}
<table><tr><th>Site</th><th>Nota</th><th>Reviews</th><th>Total, ${p.noites} noite(s)</th><th>Notas por categoria</th></tr>
${h.ofertas.map((o) => `<tr><td>${link(o.urlDatas || o.url, o.site)}${o.nome !== h.nome ? `<br><span class="leve">${esc(o.nome)}</span>` : ''}</td><td>${n1(o.nota)}</td><td>${o.reviews.toLocaleString('pt-BR')}</td><td>${dinheiro(o.preco)}</td><td class="leve">${Object.entries(o.subnotas || {}).map(([k, v]) => `${esc(k)} ${n1(v)}`).join(', ') || 'sem dado'}</td></tr>`).join('')}</table>
<p><b>Onde reservar:</b> ${esc(ondeReservar(h))}</p>
<h4>Café da manhã</h4>${h.cafe.comentarios.length ? `<p>${h.cafe.comentarios.length} comentário(s) lidos sobre o café: ${h.cafe.pos} elogiando, ${h.cafe.neg} criticando.</p>${citacoes(h.cafe.comentarios)}` : '<p class="leve">Nenhum comentário sobre o café entre os reviews lidos.</p>'}
<h4>Localização</h4><p>Nota: ${n1(h.local.nota)}. ${esc([o1.regiao, o1.distancia].filter(Boolean).join(', '))}</p>${citacoes(h.local.comentarios, 3)}
${h.outros.length ? `<h4>Outros comentários</h4>${citacoes(h.outros, 3)}` : ''}
${comod.length ? `<h4>Comodidades</h4><p>${comod.map(esc).join(', ')}</p>` : ''}</section>`;
}

function blocoHotel(p, cfg) {
  const m = p.hoteis[0];
  const desc = Object.entries(p.descartes).map(([k, v]) => `${v} por ${k}`).join(', ');
  return `<h2>Hotéis em ${esc(p.cidade)}</h2><p>${data(p.entrada)} a ${data(p.saida)}, ${p.noites} noite(s), ${p.adultos} adulto(s), ${p.quartos} quarto(s)</p>${avisos(p.avisos)}
${m ? `<div class="escolha"><b>Melhor escolha: ${esc(m.nome)}</b><br>Nota ${n1(m.nota)} em ${m.reviews.toLocaleString('pt-BR')} reviews. ${esc(ondeReservar(m))}</div>
<table><tr><th>#</th><th>Hotel</th><th>Pontos</th><th>Nota</th><th>Café</th><th>Local</th><th>Booking</th><th>Expedia</th></tr>
${p.hoteis.map((h, i) => { const pr = (s) => { const o = h.ofertas.find((x) => x.site === s); const t = o ? dinheiro(o.preco) : 'não achei'; return o && h.maisBarato === o ? `<b>${t}</b>` : t; }; return `<tr><td>${i + 1}</td><td>${esc(h.nome)}</td><td><b>${n1(h.pontos)}</b></td><td>${n1(h.nota)}</td><td>${n1(h.cafe.nota)}</td><td>${n1(h.local.nota)}</td><td>${pr('Booking')}</td><td>${pr('Expedia')}</td></tr>`; }).join('')}</table>
<p class="leve">Pontos: avaliação 50%, café 20%, localização 20%, preço 10%; o que não tem dado sai da conta. A nota do café é calculada pelos comentários lidos (precisa de pelo menos 3). Preço com * foi estimado porque o site não mostrou o total. Confira o valor final, com taxas, antes de reservar.</p>` : '<p>Nenhum hotel passou nos filtros.</p>'}
<p class="leve">Filtros: só hotéis, ${cfg.minEstrelas}+ estrelas, mínimo de ${cfg.minReviews} reviews em cada site.${desc ? ` Anúncios descartados: ${desc}.` : ''}</p>${p.hoteis.map((h, i) => secaoHotel(h, i, p, cfg)).join('')}`;
}
function blocoVoo(p) {
  const v = p.voos[0];
  const mesma = new Set(p.voos.map((x) => x.preco.moeda)).size === 1;
  return `<h2>Voo ${p.origem} para ${p.destino}</h2><p>Ida ${data(p.ida)}${p.volta ? `, volta ${data(p.volta)}` : ''}, ${p.adultos} adulto(s)</p>${avisos(p.avisos)}
${v ? `${mesma ? `<div class="escolha"><b>Mais barato: ${dinheiro(v.preco)} no ${v.site}</b><br>${esc(v.cia)}, ${esc(v.saida)} → ${esc(v.chegada)}</div>` : '<p>Os sites mostraram moedas diferentes, então a ordem não vale como comparação.</p>'}
<table><tr><th>Preço</th><th>Site</th><th>Companhia</th><th>Ida</th>${p.volta ? '<th>Volta</th>' : ''}<th>Duração</th><th>Paradas</th></tr>${p.voos.map((x) => `<tr><td><b>${dinheiro(x.preco)}</b></td><td>${link(x.url, x.site)}</td><td>${esc(x.cia)}</td><td>${esc(x.saida)} → ${esc(x.chegada)}</td>${p.volta ? `<td>${esc(x.volta || 'escolher no site')}</td>` : ''}<td>${esc(x.duracao)}</td><td>${x.paradas == null ? '?' : x.paradas || 'direto'}</td></tr>`).join('')}</table>
<p class="leve">Preço como o site mostra na lista. Pode ser por pessoa e sem bagagem: confira antes de comprar.</p>` : '<p>Nenhum voo encontrado.</p>'}`;
}
function montarHtml(resultados, cfg) {
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Relatório de viagem</title><style>${CSS}</style><body><h1>Relatório de viagem</h1><p class="leve">Pesquisado em ${esc(new Date().toLocaleString('pt-BR'))}. Preços mudam o tempo todo.</p>${resultados.map((r) => (r.tipo === 'voo' ? blocoVoo(r) : blocoHotel(r, cfg))).join('')}</body></html>`;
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
