const test = require('node:test');
const assert = require('node:assert/strict');
const { lerEntrada, gerarJanelas } = require('../src/entrada');
const t = require('../src/texto');
const { resolverEscolha } = require('../src/linken');
const { motivoDescarte, juntar, analisar, classificar, precosPorJanela } = require('../src/ranking');
const { lerVoo, melhoresVoos } = require('../src/voos');
const booking = require('../src/booking');
const expedia = require('../src/expedia');
const { Fila } = require('../src/fila');

const ler = (s) => lerEntrada(s, { hoje: '2026-12-29', adultos: 1 });

test('entrada: voos', () => {
  const { pesquisas, erros } = ler('# comentario\nCNF GRU 15/02/2027\nvoo cnf gru 15/02/2027 20/02/2027 adultos=2\nGIG LIS 05/01');
  assert.deepEqual(erros, []);
  const v = (x) => [x.tipo, x.origem, x.destino, x.ida, x.volta, x.adultos, x.flex];
  assert.deepEqual(v(pesquisas[0]), ['voo', 'CNF', 'GRU', '2027-02-15', null, 1, false]);
  assert.deepEqual(v(pesquisas[1]), ['voo', 'CNF', 'GRU', '2027-02-15', '2027-02-20', 2, false]);
  assert.equal(pesquisas[2].ida, '2027-01-05'); // sem ano e já passou: vai para o ano seguinte
});

test('entrada: voo em qualquer data do mês, com nome de cidade', () => {
  const { pesquisas, erros } = ler('cnf gru qualquer data janeiro 2027\nGru mia qualquer data jan 2027\nLondon Madrid qualquer data feb 2027\nLondon gru quaqleur data marco 2027\nNova York Paris dez\nRio de Janeiro São Paulo fev');
  assert.deepEqual(erros, []);
  const v = (x) => [x.tipo, x.origem, x.destino, x.flex, x.mes, x.inicio, x.fim, x.sky.join('-')];
  assert.deepEqual(v(pesquisas[0]), ['voo', 'CNF', 'GRU', true, '2027-01', '2027-01-01', '2027-01-31', 'cnf-gru']);
  assert.deepEqual(v(pesquisas[1]), ['voo', 'GRU', 'MIA', true, '2027-01', '2027-01-01', '2027-01-31', 'gru-mia']);
  assert.deepEqual(v(pesquisas[2]), ['voo', 'LON', 'MAD', true, '2027-02', '2027-02-01', '2027-02-28', 'lond-mad']);
  assert.deepEqual([pesquisas[2].origemCidade, pesquisas[2].destinoCidade], [true, false]);
  assert.deepEqual(v(pesquisas[3]), ['voo', 'LON', 'GRU', true, '2027-03', '2027-03-01', '2027-03-31', 'lond-gru']);
  assert.deepEqual(v(pesquisas[4]), ['voo', 'NYC', 'PAR', true, '2026-12', '2026-12-30', '2026-12-31', 'nyca-pari']); // mês atual: só o que falta
  assert.deepEqual(v(pesquisas[5]).slice(0, 5), ['voo', 'RIO', 'SAO', true, '2027-02']);
  const r = ler('Paris fev 2027\nRio de Janeiro amanha\nCNF GRU nov 2026\nvoo CNF Xyzabc jan');
  assert.deepEqual([r.pesquisas[0].tipo, r.pesquisas[0].cidade, r.pesquisas[0].janelas[0].entrada, r.pesquisas[0].janelas.at(-1).saida], ['hotel', 'Paris', '2027-02-01', '2027-03-01']);
  assert.deepEqual([r.pesquisas[1].cidade, r.pesquisas[1].flex], ['Rio de Janeiro', false]);
  assert.match(r.erros[0], /novembro de 2026 já passou/);
  assert.match(r.erros[1], /origem e destino/);
});

test('entrada: hotéis com data', () => {
  const { pesquisas, erros } = ler('HOTEL Cairo agora 3 noites\nhotel São Paulo 10/01/2027 12/01/2027 quartos=2\nRio de Janeiro amanha\nCairo agora');
  assert.deepEqual(erros, []);
  const r = (x) => [x.cidade, x.entrada, x.saida, x.noites, x.flex, x.janelas.length];
  assert.deepEqual(r(pesquisas[0]), ['Cairo', '2026-12-29', '2027-01-01', 3, false, 1]);
  assert.deepEqual(r(pesquisas[1]), ['São Paulo', '2027-01-10', '2027-01-12', 2, false, 1]);
  assert.equal(pesquisas[1].quartos, 2);
  assert.deepEqual(r(pesquisas[2]), ['Rio de Janeiro', '2026-12-30', '2027-01-01', 2, false, 1]); // sem saída: 2 noites
  assert.deepEqual(r(pesquisas[3]), ['Cairo', '2026-12-29', '2026-12-31', 2, false, 1]);
});

test('entrada: datas flexíveis', () => {
  const { pesquisas, erros } = ler('Nova York\nHOTEL Casablanca flex 3 noites\nParis flex 10/01/2027\nBelo Horizonte 2 dias');
  assert.deepEqual(erros, []);
  const [ny, casa, paris, bh] = pesquisas;
  assert.deepEqual([ny.cidade, ny.flex, ny.noites, ny.janelas.length], ['Nova York', true, 2, 6]);
  assert.deepEqual(ny.janelas[0], { entrada: '2026-12-30', saida: '2027-01-01' });
  assert.deepEqual(ny.janelas[5], { entrada: '2027-01-27', saida: '2027-01-29' }); // não passa dos 30 dias
  assert.ok(new Set(ny.janelas.map((j) => new Date(`${j.entrada}T12:00`).getDay())).size >= 5, 'dias da semana variados');
  assert.deepEqual([casa.cidade, casa.noites], ['Casablanca', 3]);
  assert.ok(casa.janelas.every((j) => (Date.parse(j.saida) - Date.parse(j.entrada)) / 864e5 === 3));
  assert.equal(paris.janelas[0].entrada, '2027-01-10');
  assert.deepEqual([bh.cidade, bh.flex], ['Belo Horizonte', true]);
  assert.equal(gerarJanelas('2027-01-01', 2, 99, 30).length, 29); // todas as datas possíveis
  assert.equal(gerarJanelas('2027-01-01', 2, 1, 30).length, 1);
});

test('entrada: erros apontam a linha', () => {
  const { pesquisas, erros } = ler('CNF GRU\nCNF GRU 31/02/2027\nCNF GRU 01/01/2020\nvoo CNF 10/01/2027\nhotel 10/01/2027\nCNF GRU 10/02/2027 05/02/2027');
  assert.equal(pesquisas.length, 0);
  assert.equal(erros.length, 6);
  assert.match(erros[0], /Linha 1.*faltou a data/);
  assert.match(erros[1], /inválida/);
  assert.match(erros[2], /já passou/);
});

test('texto: números, preços e notas', () => {
  assert.equal(t.paraNumero('1.234,56'), 1234.56);
  assert.equal(t.paraNumero('1,234.56'), 1234.56);
  assert.equal(t.paraNumero('1.234'), 1234);
  assert.equal(t.paraNumero('12,345'), 12345);
  assert.deepEqual(t.preco('R$ 2.000 R$ 1.530'), { moeda: 'BRL', valor: 1530 });
  assert.deepEqual(t.preco('EGP\u00a04,500'), { moeda: 'EGP', valor: 4500 });
  assert.equal(t.preco('sem preço'), null);
  assert.equal(t.nota('Com nota 8,6\n8,6\nFabuloso\n3.210 avaliações'), 8.6);
  assert.equal(t.nota('9.2/10 Wonderful'), 9.2);
  assert.equal(t.nota('10 de 10'), 10);
  assert.equal(t.qtdReviews('Fabuloso · 3.210 avaliações'), 3210);
  assert.equal(t.qtdReviews('1,204 verified reviews'), 1204);
  assert.equal(t.qtdReviews('1 avaliação'), 1);
  assert.equal(t.estrelas('5 de 5'), 5);
  assert.equal(t.estrelas('Propriedade 4.5 estrelas'), 4.5);
  assert.equal(t.estrelas('nada'), null);
});

test('texto: total da estadia na Expedia', () => {
  assert.deepEqual(t.precoTotal('R$ 500\npor noite\nR$ 1.650 total\ninclui impostos e taxas', 3), { moeda: 'BRL', valor: 1650 });
  assert.deepEqual(t.precoTotal('Total: R$ 1.650', 3), { moeda: 'BRL', valor: 1650 });
  assert.deepEqual(t.precoTotal('R$ 500 por noite', 3), { moeda: 'BRL', valor: 1500, estimado: true });
  assert.equal(t.precoTotal('R$ 700 R$ 500', 3), null);
  assert.deepEqual(t.precoTotal('R$ 700 R$ 500', 1), { moeda: 'BRL', valor: 500, estimado: true });
});

test('texto: residência x hotel', () => {
  for (const n of ['Nile View Apartments', 'Casa de Temporada Praia', 'Zamalek Residence', 'Cairo Hostel', 'Studio Luxo Centro', 'Pyramids Guest House', 'Sunny Holiday Home']) assert.equal(t.ehResidencia(n), true, n);
  for (const n of ['Four Seasons Hotel Cairo at Nile Plaza', 'Marriott Mena House', 'Casa Grande Hotel', 'Villa Belle Epoque', 'Steigenberger Pyramids Cairo', 'Hilton Cairo Zamalek Residences Hotel']) assert.equal(t.ehResidencia(n), false, n);
  assert.equal(t.ehResidencia('Nome Qualquer', 'Apartment'), true);
  assert.equal(t.ehResidencia('Nome Qualquer', 'Hotel'), false);
});

test('texto: sentimento sobre o café', () => {
  assert.equal(t.sentimento('Café da manhã excelente e variado. O quarto era ruim.', t.CAFE), 1);
  assert.equal(t.sentimento('Quarto ótimo. O café da manhã deixa a desejar.', t.CAFE), -1);
  assert.equal(t.sentimento('The breakfast was not very good.', t.CAFE), -1);
  assert.equal(t.sentimento('O café da manhã não é bom.', t.CAFE), -1);
  assert.equal(t.sentimento('Breakfast was great but cold.', t.CAFE), 0);
  assert.equal(t.sentimento('Tomamos café da manhã às 8h.', t.CAFE), 0);
});

test('linken: escolha de sessões', () => {
  const lista = [{ uuid: 'u1', name: 'A', status: 'stopped' }, { uuid: 'u2', name: 'B', status: 'running' }, { uuid: 'u3', name: 'C', status: 'stopped' }, { uuid: 'u4', name: '1', status: 'stopped' }];
  const nomes = (x) => resolverEscolha(lista, x).map((s) => s.name);
  assert.deepEqual(nomes('todas'), ['A', 'C', '1']);
  assert.deepEqual(nomes('3, A'), ['C', 'A']);
  assert.deepEqual(nomes('3-4'), ['C', '1']);
  assert.deepEqual(nomes('1'), ['1']); // nome exato ganha do número
  assert.deepEqual(nomes('u3,C'), ['C']);
  assert.throws(() => nomes('B'), /em uso/);
  assert.throws(() => nomes('9'), /fora da lista/);
  assert.throws(() => nomes('Z'), /não achei/);
  assert.throws(() => nomes(' , '), /nenhuma/);
});

const cfg = { minEstrelas: 4, minReviews: 300, notaMinEconomico: 8.5, agodaUrl: 'https://www.agoda.com', pricelineUrl: 'https://www.priceline.com', expediaComUrl: 'https://www.expedia.com', moeda: 'BRL', bookingUrl: 'https://www.booking.com', bookingVoosUrl: 'https://flights.booking.com', expediaUrl: 'https://www.expedia.com.br', hotelsUrl: 'https://www.hoteis.com' };

test('ranking: filtros', () => {
  const h = (x) => motivoDescarte({ nome: 'Hotel X', estrelas: 5, reviews: 900, nota: 8.5, ...x }, cfg);
  assert.equal(h({}), null);
  assert.equal(h({ estrelas: null }), null); // quem garante aí é o filtro do site
  assert.equal(h({ estrelas: 3 }), 'estrelas');
  assert.equal(h({ reviews: 299 }), 'poucos reviews');
  assert.equal(h({ reviews: null }), 'poucos reviews');
  assert.equal(h({ nome: 'Nile Apartments' }), 'residência');
  assert.equal(h({ tipo: 'Apartment' }), 'residência');
});

test('ranking: junta o mesmo hotel e não mistura parecidos', () => {
  const o = (site, nome, valor, nota = 9, reviews = 1000) => ({ site, nome, nota, reviews, estrelas: 5, preco: valor && { moeda: 'BRL', valor } });
  const r = juntar([
    [o('Booking', 'Four Seasons Hotel Cairo at Nile Plaza', 3000), o('Booking', 'Hilton Cairo Zamalek', 900), o('Booking', 'Kempinski Nile Hotel', 1500)],
    [o('Expedia', 'Four Seasons Hotel Cairo At Nile Plaza', 2800), o('Expedia', 'Hilton Cairo Heliopolis', 700), o('Expedia', 'Four Seasons Hotel Cairo at The First Residence', 2500)],
    [o('Hotels.com', 'Four Seasons Cairo at Nile Plaza', 2700), o('Hotels.com', 'Kempinski Nile Hotel Garden City Cairo', 1400)],
  ], 'Cairo');
  assert.equal(r.length, 6);
  assert.deepEqual(r[0].ofertas.map((x) => x.site), ['Booking', 'Expedia', 'Hotels.com']);
  const fs = analisar(r[0]);
  assert.equal(fs.maisBarato.site, 'Hotels.com');
  assert.equal(fs.reviews, 3000);
  assert.deepEqual(r[2].ofertas.map((x) => x.site), ['Booking']); // 'Garden City' não é certeza: fica separado
});

test('ranking: ordem e pesos', () => {
  const h = (nome, nota, reviews, valor, textos = [], subnotas = {}) => analisar({ nome, ofertas: [{ site: 'Booking', nome, nota, reviews, preco: { moeda: 'BRL', valor }, textos, subnotas }] });
  const cafeBom = Array.from({ length: 4 }, (_, i) => ({ texto: `Café da manhã excelente, opção ${i}`, tom: 1 }));
  const cafeRuim = Array.from({ length: 4 }, (_, i) => ({ texto: `Café da manhã fraco e repetitivo ${i}`, tom: -1 }));
  const r = classificar([h('Ruim', 8.8, 2000, 1000, cafeRuim), h('Bom', 8.8, 2000, 1000, cafeBom), h('PoucosReviews', 9.0, 300, 1000)]);
  assert.deepEqual(r.map((x) => x.nome), ['Bom', 'PoucosReviews', 'Ruim']);
  assert.ok(r[0].cafe.nota > 8 && r[2].cafe.nota < 2);
  assert.equal(r[1].cafe.nota, null);
  // moedas diferentes: não compara preço
  const a = h('A', 9, 1000, 100);
  const b = analisar({ nome: 'B', ofertas: [{ site: 'Booking', nome: 'B', nota: 9, reviews: 1000, preco: { moeda: 'USD', valor: 5 } }] });
  classificar([a, b]);
  assert.equal(a.pontos, b.pontos);
});

test('cartões e URLs dos sites', () => {
  const p = { cidade: 'Cairo', entrada: '2026-12-29', saida: '2027-01-01', noites: 3, adultos: 2, quartos: 1 };
  const ub = new URL(booking.urlHoteis(p, cfg));
  assert.equal(ub.searchParams.get('nflt'), 'ht_id=204;class=4;class=5');
  assert.equal(ub.searchParams.get('checkout'), '2027-01-01');
  const ue = new URL(expedia.urlHoteis(p, cfg));
  assert.deepEqual(ue.searchParams.getAll('star'), ['40', '50']);
  assert.equal(ue.searchParams.get('lodging'), 'HOTEL');
  const v = { origem: 'CNF', destino: 'GRU', ida: '2027-02-15', volta: '2027-02-20', adultos: 1 };
  assert.match(decodeURIComponent(expedia.urlVoos(v, cfg)), /leg1=from:CNF,to:GRU,departure:15\/02\/2027TANYT/);
  assert.match(decodeURIComponent(expedia.urlVoos(v, { ...cfg, expediaUrl: 'https://www.expedia.com' })), /departure:02\/15\/2027TANYT/);
  assert.match(booking.urlVoos(v, cfg), /\/flights\/CNF\.AIRPORT-GRU\.AIRPORT\/\?type=ROUNDTRIP.*return=2027-02-20/);

  const cb = booking.lerCartao({ titulo: 'Hotel Um', link: 'https://b/hotel/eg/um.html?x=1', foto: 'f', rotulos: '5 de 5', campos: { 'review-score': 'Com nota 8,6\n8,6\nFabuloso\n3.210 avaliações', 'price-and-discounted-price': 'R$ 2.000 R$ 1.500', 'taxes-and-charges': '+ R$ 300 de impostos e taxas', address: 'Zamalek, Cairo', distance: 'a 2 km do centro' } });
  assert.deepEqual([cb.nota, cb.reviews, cb.estrelas, cb.preco.valor, cb.url], [8.6, 3210, 5, 1800, 'https://b/hotel/eg/um.html']);
  const ce = expedia.lerCartao({ titulo: 'Galeria de fotos', titulos: ['Galeria de fotos de Hotel Um', 'Hotel Um'], link: 'https://e/h1.Hotel-Information?a=1', foto: 'f', rotulos: '', ocultos: '9,0 de 10\n5 de 5', texto: 'Hotel Um\n9,0\nMaravilhoso\n1.204 avaliações\nR$ 550\npor noite\nR$ 1.700 total', campos: {} }, 3);
  assert.deepEqual([ce.nome, ce.nota, ce.reviews, ce.preco.valor], ['Hotel Um', 9, 1204, 1700]);
});

test('hotels.com e preço por janela', () => {
  const hotels = require('../src/hotels');
  assert.equal(hotels.buscarVoos, undefined);
  assert.match(hotels.urlHoteis({ cidade: 'Paris', entrada: '2027-01-10', saida: '2027-01-12', adultos: 1, quartos: 1 }, cfg), /^https:\/\/www\.hoteis\.com\/Hotel-Search\?destination=Paris&startDate=2027-01-10/);
  const brl = (valor) => ({ moeda: 'BRL', valor });
  const j = precosPorJanela({ ofertas: [
    { site: 'Booking', precos: [{ entrada: '2027-01-10', saida: '2027-01-12', preco: brl(900) }, { entrada: '2027-01-05', saida: '2027-01-07', preco: brl(700) }] },
    { site: 'Expedia', precos: [{ entrada: '2027-01-10', saida: '2027-01-12', preco: brl(850) }] },
    { site: 'Hotels.com' },
  ] });
  assert.deepEqual(j.map((x) => [x.entrada, x.site, x.preco.valor]), [['2027-01-05', 'Booking', 700], ['2027-01-10', 'Expedia', 850]]);
});

test('estrelas mais baixas só com nota alta', () => {
  const h = (x) => motivoDescarte({ nome: 'Hotel X', reviews: 900, ...x }, cfg, 3);
  assert.equal(h({ estrelas: 3, nota: 8.9 }), null);
  assert.equal(h({ estrelas: 3, nota: 8.2 }), 'nota baixa para menos de 4 estrelas');
  assert.equal(h({ estrelas: 2, nota: 9.5 }), 'estrelas');
  assert.equal(h({ estrelas: 4, nota: 7.9 }), null);
  const { pesquisas, erros } = ler('Nova York estrelas=3\nParis estrelas=9');
  assert.equal(pesquisas[0].estrelas, 3);
  assert.match(erros[0], /1 a 5/);
});

test('câmbio e preço estimado', () => {
  const cot = require('../src/cotacoes');
  const taxas = cot.ler('USD=5,60, eur:6.1');
  assert.deepEqual(taxas, { USD: 5.6, EUR: 6.1 });
  assert.throws(() => cot.ler('dolar=5'), /não entendi/);
  const usadas = new Set();
  assert.deepEqual(cot.converter({ moeda: 'USD', valor: 100, estimado: true }, cfg, taxas, usadas), { moeda: 'BRL', valor: 560, estimado: true, original: { moeda: 'USD', valor: 100 } });
  assert.deepEqual([...usadas], ['USD']);
  assert.deepEqual(cot.converter({ moeda: 'BRL', valor: 100 }, cfg, taxas), { moeda: 'BRL', valor: 100 });
  assert.deepEqual(cot.converter({ moeda: 'EGP', valor: 100 }, cfg, taxas), { moeda: 'EGP', valor: 100 }); // sem cotação: fica como está
  // diária sem impostos não ganha de um total de verdade
  const o = (site, valor, estimado) => ({ site, nome: 'H', nota: 9, reviews: 1000, preco: { moeda: 'BRL', valor, estimado } });
  assert.equal(analisar({ nome: 'H', ofertas: [o('Booking', 1000), o('Agoda', 800, true)] }).maisBarato.site, 'Booking');
  assert.equal(analisar({ nome: 'H', ofertas: [o('Priceline', 900, true), o('Agoda', 800, true)] }).maisBarato.site, 'Agoda');
});

test('agoda e priceline: cartão lido pelo texto', () => {
  const agoda = require('../src/agoda');
  const c = agoda.lerCartao({ texto: 'Nile Grand Hotel\nZamalek, Cairo - 2,5 km do centro\n8,9 Excelente\n1.500 avaliações\nR$ 400\nPor noite antes de impostos e taxas', rotulos: '', titulos: [], titulo: '', link: 'https://www.agoda.com/pt-br/nile-grand/hotel/cairo-eg.html?x=1', foto: '', campos: { 'hotel-name': 'Nile Grand Hotel' } }, 2);
  assert.deepEqual([c.nome, c.nota, c.reviews, c.preco.valor, c.preco.estimado, c.estrelas], ['Nile Grand Hotel', 8.9, 1500, 800, true, null]);
  assert.equal(agoda.estrelasIncertas, true);
  const pcln = require('../src/priceline');
  const d = pcln.lerCartao({ texto: 'The Midtown Hotel\n0.4 mi from center\n8.6 Very Good (2,310 Ratings)\n$189', rotulos: '4 star', titulos: ['The Midtown Hotel'], titulo: '', link: 'https://www.priceline.com/relax/at/123?a=1', foto: '', campos: {} }, 2);
  assert.deepEqual([d.nome, d.nota, d.reviews, d.preco, d.estrelas, d.url], ['The Midtown Hotel', 8.6, 2310, { moeda: 'USD', valor: 378, estimado: true }, 4, 'https://www.priceline.com/relax/at/123']);
  assert.equal(t.notaPertoDePalavra('2,5 km do centro\nSem avaliação'), null);
  const { sitesAtivos } = require('../src/sites');
  assert.deepEqual(sitesAtivos({ sites: ['agoda', 'booking'] }).map((x) => x.nome), ['Agoda', 'Booking']);
  assert.throws(() => sitesAtivos({ sites: ['trivago'] }), /não conheço/);
});

test('skyscanner: endereços e calendário', () => {
  const sky = require('../src/skyscanner');
  const c = { ...cfg, skyscannerUrl: 'https://www.skyscanner.com.br' };
  const p = { sky: ['lond', 'mad'], adultos: 1, ida: '2027-02-09', volta: null };
  assert.match(sky.urlMes(p, c, '2027-02'), /\/transport\/flights\/lond\/mad\/\?.*rtn=0.*oym=2702&selectedoday=01/);
  assert.match(sky.urlVoos(p, c), /\/transport\/flights\/lond\/mad\/270209\/\?adultsv2=1/);
  assert.deepEqual(sky.lerDia({ texto: '9\nR$ 412', rotulo: '' }, '2027-02'), { data: '2027-02-09', preco: { moeda: 'BRL', valor: 412 } });
  assert.deepEqual(sky.lerDia({ texto: '15', rotulo: 'segunda-feira, 15 de fevereiro de 2027. R$ 1.380' }, '2027-02').preco.valor, 1380);
  assert.equal(sky.lerDia({ texto: '15', rotulo: '' }, '2027-02'), null);
  assert.match(booking.urlVoos({ origem: 'LON', destino: 'MAD', origemCidade: true, ida: '2027-02-09', adultos: 1 }, cfg), /\/flights\/LON\.CITY-MAD\.AIRPORT\//);
});

test('voos', () => {
  const v = lerVoo({ texto: 'LATAM Airlines\n06:10\nCNF\n07:25\nGRU\nDireto\n1h 15min\nR$ 412', rotulos: '', campos: {} }, 'Booking', 'u');
  assert.deepEqual([v.cia, v.saida, v.chegada, v.paradas, v.preco.valor, v.duracao], ['LATAM', '06:10', '07:25', 0, 412, '1h 15min']);
  const e = lerVoo({ texto: '6:10am - 9:40am\nGol\n1 parada\n3h 30m\nR$ 380 R$ 350', rotulos: '', campos: {} }, 'Expedia', 'u');
  assert.deepEqual([e.cia, e.paradas, e.preco.valor], ['GOL', 1, 350]);
  assert.equal(lerVoo({ texto: 'propaganda', rotulos: '', campos: {} }, 'x', 'u'), null);
  assert.deepEqual(melhoresVoos([e, v, { ...v }]).map((x) => x.preco.valor), [350, 412]);
});

test('fila: nunca usa a mesma sessão duas vezes ao mesmo tempo', async () => {
  const fila = new Fila(['s1', 's2']);
  const emUso = new Set();
  let pico = 0;
  await Promise.all(Array.from({ length: 9 }, (_, i) => fila.usar(async (s) => {
    assert.ok(!emUso.has(s));
    emUso.add(s); pico = Math.max(pico, emUso.size);
    await new Promise((r) => setTimeout(r, 5));
    emUso.delete(s);
    if (i === 3) throw new Error('falha');
  }).catch(() => {})));
  assert.equal(pico, 2);
  assert.equal(fila.livres.length, 2);
});
