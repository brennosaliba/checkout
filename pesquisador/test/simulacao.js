// Ensaio completo sem internet: um Linken Sphere de mentira e páginas de mentira
// no formato que o script espera. Confere o fluxo inteiro, não os sites de verdade.
// Uso: node test/simulacao.js   (CHROME=/caminho/do/chrome se precisar)
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const CHROME = process.env.CHROME || undefined;
function png(r, g, b) {
  const crc = (buf) => { let c, n = ~0; for (const x of buf) { c = (n ^ x) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; n = (n >>> 8) ^ c; } return ~n >>> 0; };
  const bloco = (tipo, dados) => { const t = Buffer.concat([Buffer.from(tipo), dados]); const o = Buffer.alloc(8 + dados.length + 4); o.writeUInt32BE(dados.length); t.copy(o, 4); o.writeUInt32BE(crc(t), 8 + dados.length); return o; };
  const [w, h] = [320, 200];
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  const linha = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3).map((_, i) => [r, g, b][i % 3])]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', ihdr), bloco('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(linha)))), bloco('IEND', Buffer.alloc(0))]);
}

const HOTEIS = [
  { id: 'nilo', b: 'Grand Nile Palace Hotel', e: 'Grand Nile Palace Hotel Cairo', est: 5, bn: '9,1', br: '4.812', bp: 'R$ 2.400', en: '9,2', er: '2.130', et: 'R$ 2.250', cafe: [1, 1, 1, 1, -1] },
  { id: 'piramide', b: 'Pyramids Royal House', e: 'Pyramids Royal House', est: 4, bn: '8,7', br: '1.950', bp: 'R$ 1.200', en: '8,6', er: '880', et: 'R$ 1.310', cafe: [1, -1, -1, -1, -1] },
  { id: 'apto', b: 'Zamalek Luxury Apartments', est: 5, bn: '9,8', br: '900', bp: 'R$ 800' },
  { id: 'novo', b: 'Brand New Tower Hotel', est: 5, bn: '9,9', br: '12', bp: 'R$ 900' },
  { id: 'simples', b: 'Budget Inn Cairo', est: 3, bn: '8,9', br: '3.000', bp: 'R$ 300' },
  { id: 'soexp', e: 'Citadel Gardens Hotel', est: 4, en: '8,9', er: '1.500', et: 'R$ 1.000', cafe: [1, 1, 1] },
];
const FRASES = { 1: 'O café da manhã é excelente, muito variado.', '-1': 'Café da manhã fraco e repetitivo.' };
const html = (corpo) => `<!doctype html><meta charset="utf-8"><title>Resultados</title><body>${corpo}<p>${'texto '.repeat(400)}</p></body>`;
const ld = (h, nome, nota, n) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Hotel', name: nome, address: { streetAddress: `Rua ${h.id}, 100`, addressLocality: 'Cairo', addressCountry: 'Egito' }, aggregateRating: { ratingValue: Number(nota.replace(',', '.')), bestRating: 10, reviewCount: Number(n.replace('.', '')) } })}</script>`;

function sites(base) {
  return (req, res) => {
    const u = new URL(req.url, base);
    const hcom = u.pathname.startsWith('/hcom') ? '/hcom' : '';
    u.pathname = u.pathname.slice(hcom.length);
    // Preço muda conforme a data de entrada (e o Hotels.com é um pouco mais barato).
    const dataIn = u.searchParams.get('checkin') || u.searchParams.get('startDate') || '';
    const fator = (1 + (Number(dataIn.slice(-2)) % 5) / 10) * (hcom ? 0.95 : 1);
    const rs = (t) => `R$ ${Math.round(Number(t.replace(/\D/g, '')) * fator).toLocaleString('pt-BR')}`;
    const ok = (corpo, tipo = 'text/html; charset=utf-8') => { res.writeHead(200, { 'content-type': tipo }); res.end(corpo); };
    const h = HOTEIS.find((x) => u.pathname.includes(`/${x.id}.`));
    // Skyscanner: calendário do mês (dia 9 é o mais barato) e lista de voos do dia.
    if (u.pathname.startsWith('/sky/transport/flights/')) {
      const partes = u.pathname.split('/').filter(Boolean);
      if (u.searchParams.get('oym')) return ok(html(`<div role="grid">${Array.from({ length: 28 }, (_, i) => `<button aria-label="dia ${i + 1}">${i + 1}<br>R$ ${i + 1 === 9 ? 290 : 400 + i * 7}</button>`).join('')}</div>`));
      assert.match(partes[5], /^\d{6}$/);
      return ok(html(`<div class="FlightsTicket_container__x1"><div>LATAM</div><div>07:00</div><div>08:15</div><div>Direto</div><div>1h 15</div><div>R$ 301</div></div>`));
    }
    // Agoda: cartões com data-selenium, sem estrelas, diária sem impostos.
    if (u.pathname === '/agoda/pt-br/search') {
      assert.equal(u.searchParams.get('priceCur'), 'BRL');
      const lista = [...HOTEIS.filter((x) => x.e), { id: 'misterio', e: 'Mystery Stars Hotel', en: '9,5', er: '5.000', et: 'R$ 300' }];
      return ok(html(lista.map((x) => `<li data-selenium="hotel-item"><a href="/agoda/pt-br/${x.id}/hotel/cairo-eg.html?los=2"><span data-selenium="hotel-name">${x.e}</span></a><div>2,5 km do centro</div><div>${x.en} Excelente</div><div>${x.er} avaliações</div><div>${rs(x.et.replace(/\d$/, ''))}</div><div>Por noite antes de impostos e taxas</div></li>`).join('')));
    }
    // Priceline: sem o seletor esperado, para exercitar a leitura pelos links. Preço em dólar.
    if (u.pathname.startsWith('/pcln/relax/in/')) {
      return ok(html(HOTEIS.filter((x) => x.e).map((x) => `<div class="qualquer"><div><a href="/pcln/relax/at/${HOTEIS.indexOf(x) + 100}"><h3>${x.e}</h3></a><span aria-label="${x.est} star"></span><p>${x.en.replace(',', '.')} Very Good (${x.er.replace('.', ',')} Ratings)</p><p>$${Math.round(Number(x.et.replace(/\D/g, '')) * fator / 12)}</p></div></div>`).join('')));
    }
    if (u.pathname.startsWith('/agoda/') || u.pathname.startsWith('/pcln/relax/at/')) {
      const g = HOTEIS[Number(u.pathname.split('/relax/at/')[1]) - 100] || HOTEIS.find((x) => u.pathname.includes(`/${x.id}`)) || { id: 'misterio', e: 'Mystery Stars Hotel', en: '9,5', er: '5.000' };
      return ok(html(`${ld(g, g.e, g.en, g.er)}<h1>${g.e}</h1><p itemprop="reviewBody">Breakfast was excellent and the location is perfect for walking.</p>`));
    }
    if (/\.png$/.test(u.pathname)) return ok(png(...[[20, 80, 110], [200, 150, 60], [60, 130, 90]][u.pathname.length % 3]), 'image/png');
    if (u.pathname.startsWith('/searchresults')) {
      assert.equal(u.searchParams.get('nflt'), 'ht_id=204;class=4;class=5');
      return ok(html(HOTEIS.filter((x) => x.b).map((x) => `<div data-testid="property-card"><a data-testid="title-link" href="/hotel/eg/${x.id}.html?checkin=1"><img src="${base}/images/hotel/${x.id}.png"><div data-testid="title">${x.b}</div></a><div aria-label="${x.est} de 5"></div><span data-testid="address">Zamalek, Cairo</span><span data-testid="distance">a 2 km do centro</span><div data-testid="review-score"><div>Com nota ${x.bn}</div><div>${x.bn}</div><div>Fabuloso</div><div>${x.br} avaliações</div></div><span data-testid="price-and-discounted-price">${rs(x.bp)}</span><div data-testid="taxes-and-charges">+ R$ 100 de impostos e taxas</div></div>`).join('')));
    }
    if (u.pathname.startsWith('/hotel/eg/')) {
      return ok(html(`${ld(h, h.b, h.bn, h.br)}<h2>${h.b}</h2><img src="${base}/images/hotel/${h.id}-1.png"><img src="${base}/images/hotel/${h.id}-22.png">
<div data-testid="review-subscore"><div>Localização</div><div>9,4</div></div><div data-testid="review-subscore"><div>Limpeza</div><div>9,0</div></div>
<div data-testid="property-most-popular-facilities-wrapper"><ul><li>Piscina</li><li>Wi-Fi grátis</li></ul></div>
<div data-testid="featuredreview-text">Localização perfeita, perto do Nilo e do museu.</div>
<button data-testid="fr-read-all-reviews" onclick="document.getElementById('r').hidden=false">Ler todas</button>
<div id="r" hidden>${(h.cafe || []).map((c, i) => `<div data-testid="review-card"><div data-testid="review-${c > 0 ? 'positive' : 'negative'}-text">${FRASES[c]} Hóspede ${i}.</div></div>`).join('')}<div data-testid="review-card"><div data-testid="review-negative-text">O elevador demorava bastante para chegar.</div></div></div>`));
    }
    if (u.pathname === '/Hotel-Search') {
      assert.deepEqual(u.searchParams.getAll('star'), ['40', '50']);
      return ok(html(HOTEIS.filter((x) => x.e).map((x) => `<div data-stid="lodging-card-responsive"><h3>Galeria de fotos de ${x.e}</h3><img src="${base}/lodging/${x.id}.png"><a href="${hcom}/${x.id}.Hotel-Information?chkin=1"></a><h3>${x.e}</h3><span class="is-visually-hidden">${x.en} de 10</span><div>${x.en}</div><div>Muito bom</div><div>${x.er} avaliações</div><div>R$ 500 por noite</div><div>${rs(x.et)} total</div></div>`).join('')));
    }
    if (u.pathname.endsWith('.Hotel-Information')) {
      return ok(html(`${ld(h, h.e, h.en, h.er)}<h1>${h.e}</h1><img src="${base}/lodging/${h.id}-9.png"><div data-stid="content-hotel-address">Avenida ${h.id}, 55, Cairo</div>
<button data-stid="reviews-link" onclick="document.getElementById('r').hidden=false">Ver avaliações</button>
<div id="r" hidden><div>9,0/10 Limpeza</div><div>8,8/10 Localização</div>${(h.cafe || []).map((c, i) => `<article itemprop="review"><span itemprop="description">${c > 0 ? 'Breakfast was amazing, great variety.' : 'The breakfast was not good at all.'} Guest ${i}.</span></article>`).join('')}<article itemprop="review"><span itemprop="description">Great location, close to the metro station.</span></article></div>`));
    }
    if (u.pathname.startsWith('/flights/')) return ok(html(`<div data-testid="searchresults_card"><div>LATAM Airlines</div><div>06:10</div><div>CNF</div><div>07:25</div><div>GRU</div><div>Direto</div><div>1h 15min</div><div data-testid="flight_card_price_main_price">R$ 412</div></div><div data-testid="searchresults_card"><div>Azul</div><div>09:00</div><div>12:30</div><div>1 parada</div><div>3h 30min</div><div data-testid="flight_card_price_main_price">R$ 380</div></div>`));
    if (u.pathname === '/Flights-Search') return ok(html(`<li data-test-id="offer-listing"><div>6:10 - 7:25</div><div>Gol</div><div>Sem escalas</div><div>1h 15m</div><div>R$ 399</div></li>`));
    res.writeHead(404); res.end('nada');
  };
}

function linkenFalso() {
  const sessoes = [{ uuid: 'u1', name: 'Conta A', status: 'stopped' }, { uuid: 'u2', name: 'Conta B', status: 'stopped' }, { uuid: 'u3', name: 'Ocupada', status: 'running' }];
  const abertos = {};
  let porta = 9411;
  const log = [];
  const servidor = http.createServer(async (req, res) => {
    let corpo = '';
    for await (const c of req) corpo += c;
    const j = corpo ? JSON.parse(corpo) : {};
    const ok = (o, st = 200) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    log.push(`${req.method} ${req.url} ${j.uuid || ''}`.trim());
    if (req.method === 'GET' && req.url === '/sessions') return ok(sessoes);
    const s = sessoes.find((x) => x.uuid === j.uuid);
    if (!s) return ok({ error: 'not found' }, 404);
    if (req.url === '/sessions/start') {
      const p = porta++;
      s.status = 'running';
      // Como no programa de verdade: responde antes de o navegador estar no ar.
      setTimeout(async () => { abertos[s.uuid] = await chromium.launch({ executablePath: CHROME, args: [`--remote-debugging-port=${p}`] }); }, 2500);
      return ok({ debug_port: p, uuid: s.uuid });
    }
    if (req.url === '/sessions/stop') { await abertos[s.uuid]?.close(); delete abertos[s.uuid]; s.status = 'stopped'; return ok({}); }
    ok({}, 404);
  });
  return { servidor, sessoes, log, abertos };
}

(async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'pesquisador-'));
  const ls = linkenFalso();
  const web = http.createServer((q, r) => sites(`http://127.0.0.1:${web.address().port}`)(q, r));
  await new Promise((r) => ls.servidor.listen(0, '127.0.0.1', r));
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${web.address().port}`;
  const txt = path.join(pasta, 'viagens.txt');
  const d = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('pt-BR');
  const mesQueVem = new Date(Date.now() + 40 * 864e5).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  fs.writeFileSync(txt, `# ensaio\nCNF GRU ${d(10)}\nLondon Madrid qualquer data ${mesQueVem}\nCairo agora 3 noites\nParis\n`);
  const filho = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'index.js'), txt], {
    stdio: 'inherit',
    env: { ...process.env, LS_API_URL: `http://127.0.0.1:${ls.servidor.address().port}`, LS_SESSION: process.env.LS_SESSION ?? 'todas', BOOKING_URL: base, BOOKING_VOOS_URL: base, EXPEDIA_URL: base, HOTELS_URL: `${base}/hcom`, EXPEDIA_COM_URL: base, AGODA_URL: `${base}/agoda`, PRICELINE_URL: `${base}/pcln`, COTACOES: 'USD=5.50', SITES: 'booking,expedia,hotels,agoda,priceline,skyscanner', SKYSCANNER_URL: `${base}/sky`, DIAS_VOO: '2', NOTA_MIN_ECONOMICO: '8.5', NOITES: '2', JANELAS: '6', DIAS: '30', PASTA_SAIDA: pasta, PAUSA_MS: '40', ESPERA_MS: '3000', MIN_ESTRELAS: '4', MIN_REVIEWS: '300', MAX_HOTEIS: '6', ADULTOS: '1', MOEDA: 'BRL', PDF_NAVEGADOR: CHROME || '' },
  });
  const codigo = await new Promise((r) => filho.on('exit', r));
  ls.servidor.close(); web.close();
  await Promise.all(Object.values(ls.abertos).map((b) => b.close()));
  assert.equal(codigo, 0, 'o script terminou com erro');
  const arqs = fs.readdirSync(pasta);
  const pdf = arqs.find((a) => a.endsWith('.pdf'));
  const rel = fs.readFileSync(path.join(pasta, arqs.find((a) => a.endsWith('.html'))), 'utf8');
  assert.ok(fs.statSync(path.join(pasta, pdf)).size > 20000, 'PDF vazio');
  assert.deepEqual(ls.log.filter((l) => l.includes('start')).sort(), ['POST /sessions/start u1', 'POST /sessions/start u2']);
  assert.deepEqual(ls.log.filter((l) => l.includes('stop')).sort(), ['POST /sessions/stop u1', 'POST /sessions/stop u2']);
  assert.ok(ls.sessoes.slice(0, 2).every((s) => s.status === 'stopped'), 'sessão ficou aberta');
  for (const fora of ['Apartments', 'Brand New Tower', 'Budget Inn', 'Mystery Stars']) assert.ok(!rel.includes(fora), `${fora} devia ter sido filtrado`);
  for (const dentro of ['Grand Nile Palace Hotel', 'Pyramids Royal House', 'Citadel Gardens Hotel', 'Rua nilo, 100', 'data:image/png;base64', 'Hotéis em Paris', 'Testei 6 períodos', 'Preço por data', 'Hotels.com', 'Agoda', 'Priceline', 'Voo LON para MAD', 'Dias mais baratos do período', 'Skyscanner', 'Câmbio usado', '1 USD = R$', 'diária sem impostos', 'Resumo: o que eu escolheria', 'LATAM']) assert.ok(rel.includes(dentro), `faltou "${dentro}" no relatório`);
  assert.match(rel, /O mais barato que achei sai por R\$\s\d+ n[oa] \w+<\/b>, \w+ 09\//);
  assert.match(rel, /Em Cairo eu ficaria no /);
  assert.match(rel, /O melhor preço é R\$\s[\d.]+ no Hotels\.com, de /);
  assert.match(rel, /≈ R\$\s[\d.]+\* <span class="leve">\(US\$\s\d+\)/);
  assert.ok(!/debug/.test(arqs.join()), 'gerou tela de erro');
  console.log(`\nEnsaio OK. Relatório em ${path.join(pasta, pdf)}`);
})().catch((e) => { console.error(`\nEnsaio FALHOU: ${e.message}`); process.exit(1); });
