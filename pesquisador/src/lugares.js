// Cidades e aeroportos para voos. Aceita sigla IATA (CNF, GRU) ou o nome da cidade.
// sky = código no Skyscanner quando é diferente da sigla.
const semAcento = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const CIDADES = [
  ['LON', 'london|londres', 'lond'], ['NYC', 'nova york|new york|nova iorque', 'nyca'], ['PAR', 'paris', 'pari'],
  ['SAO', 'sao paulo|sampa'], ['RIO', 'rio de janeiro|rio'], ['BHZ', 'belo horizonte|bh'], ['ROM', 'roma|rome'], ['MIL', 'milao|milan|milano'],
  ['BUE', 'buenos aires'], ['CHI', 'chicago'], ['YTO', 'toronto'], ['TYO', 'toquio|tokyo'], ['WAS', 'washington'],
];
const AEROPORTOS = [
  ['MAD', 'madrid|madri'], ['MIA', 'miami'], ['LIS', 'lisboa|lisbon'], ['OPO', 'porto'], ['BCN', 'barcelona'], ['CAI', 'cairo'], ['CMN', 'casablanca|casa blanca'],
  ['RAK', 'marrakech|marraquexe'], ['SCL', 'santiago'], ['MCO', 'orlando'], ['AMS', 'amsterdam|amsterda'], ['FRA', 'frankfurt'], ['DXB', 'dubai'],
  ['IST', 'istambul|istanbul'], ['BSB', 'brasilia'], ['SSA', 'salvador'], ['REC', 'recife'], ['FOR', 'fortaleza'], ['POA', 'porto alegre'],
  ['CWB', 'curitiba'], ['FLN', 'florianopolis|floripa'], ['CUN', 'cancun'], ['BOG', 'bogota'], ['LIM', 'lima'], ['LAX', 'los angeles'], ['BER', 'berlim|berlin'],
  ['DUB', 'dublin'], ['ZRH', 'zurique|zurich'], ['VIE', 'viena|vienna'], ['ATH', 'atenas|athens'], ['MEX', 'cidade do mexico|mexico city'], ['MVD', 'montevideu|montevideo'],
];
const NOMES = new Map();
const METRO = new Map();
for (const [lista, cidade] of [[CIDADES, true], [AEROPORTOS, false]]) {
  for (const [codigo, nomes, sky] of lista) {
    const lugar = { codigo, cidade, sky: sky || codigo.toLowerCase() };
    if (cidade) METRO.set(codigo, lugar);
    for (const n of nomes.split('|')) NOMES.set(n, lugar);
  }
}

// Lê as palavras como uma lista de lugares. Devolve null se sobrar palavra que não é lugar.
function lerLugares(palavras) {
  const t = palavras.map((p) => semAcento(p.toLowerCase()));
  const lugares = [];
  for (let i = 0; i < t.length;) {
    let achou = null;
    for (let n = Math.min(3, t.length - i); n >= 1 && !achou; n--) {
      const nome = t.slice(i, i + n).join(' ');
      const lugar = NOMES.get(nome) || (n === 1 && /^[a-z]{3}$/.test(nome) ? METRO.get(nome.toUpperCase()) || { codigo: nome.toUpperCase(), cidade: false, sky: nome } : null);
      if (lugar) achou = [lugar, n];
    }
    if (!achou) return null;
    lugares.push(achou[0]);
    i += achou[1];
  }
  return lugares;
}
module.exports = { lerLugares };
