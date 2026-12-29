// Interpreta os textos que os sites mostram (português e inglês).
const { semAcento } = require('./entrada');
const limpar = (s) => (s || '').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/[ \t]+/g, ' ').trim();

// "1.234,56", "1,234.56", "1.234", "8,6"
function paraNumero(s) {
  s = s.replace(/[.,]+$/, '');
  const m = s.match(/^(.*)[.,](\d{1,2})$/);
  return m ? Number(`${m[1].replace(/\D/g, '')}.${m[2]}`) : Number(s.replace(/\D/g, ''));
}

const MOEDA = /(R\$|US\$|BRL|USD|EGP|EUR|GBP|E£|\$|€|£)\s*(\d[\d.,]*)/g;
const CODIGO = { 'R$': 'BRL', 'US$': 'USD', $: 'USD', '€': 'EUR', '£': 'GBP', 'E£': 'EGP' };
function valores(texto) {
  return [...limpar(texto).matchAll(MOEDA)].map((m) => ({
    moeda: CODIGO[m[1]] || m[1], valor: paraNumero(m[2]), inicio: m.index, fim: m.index + m[0].length,
  }));
}
const preco = (texto) => { const v = valores(texto).pop(); return v ? { moeda: v.moeda, valor: v.valor } : null; };

// Preço total da estadia num cartão da Expedia, que mistura diária, total e preço riscado.
function precoTotal(texto, noites) {
  const t = limpar(texto).replace(/\n+/g, ' | ');
  const vs = valores(t);
  const perto = (re) => vs.filter((v, i) => {
    const depois = t.slice(v.fim, Math.min(v.fim + 28, vs[i + 1]?.inicio ?? Infinity));
    const antes = t.slice(Math.max(0, v.inicio - 14, vs[i - 1]?.fim ?? 0), v.inicio);
    return re.test(depois) || re.test(antes);
  }).pop();
  const total = perto(/\btotal\b/i);
  if (total) return { moeda: total.moeda, valor: total.valor };
  const diaria = perto(/noite|di[aá]ria|night/i);
  if (diaria) return { moeda: diaria.moeda, valor: diaria.valor * noites, estimado: true };
  // Sem rótulo só dá para confiar quando é uma noite.
  const ultimo = noites === 1 && vs.pop();
  return ultimo ? { moeda: ultimo.moeda, valor: ultimo.valor, estimado: true } : null;
}

function nota(texto) {
  const t = limpar(texto);
  const m = t.match(/\b(10|\d[.,]\d|\d)\s*(?:\/\s*10|de 10|out of 10)/i)
    || t.match(/(?:pontuação|nota|scored|avaliad\w+ com)[^\d]{0,15}(10|\d[.,]\d)\b/i)
    || t.match(/(?:^|\n|\s)(10|\d[.,]\d)(?=\s|$)/);
  return m ? paraNumero(m[1]) : null;
}
// Para cartões lidos pelo texto inteiro: só aceita o número que está colado numa palavra de avaliação,
// para não confundir com "2,5 km do centro".
const PALAVRA_NOTA = '(?:excepcional|excelente|muito bom|bom|fabuloso|maravilhoso|soberbo|agradável|incrível|exceptional|excellent|very good|good|wonderful|superb|fabulous|awesome|amazing|pleasant|review score|guest rating|nota)';
function notaPertoDePalavra(texto) {
  const t = limpar(texto).replace(/\n+/g, ' ');
  const m = t.match(new RegExp(`\\b(10|\\d[.,]\\d)\\s*(?:\\/\\s*10)?\\s*${PALAVRA_NOTA}`, 'i'))
    || t.match(new RegExp(`${PALAVRA_NOTA}\\s*:?\\s*(10|\\d[.,]\\d)(?![.,]?\\d)`, 'i'))
    || t.match(/\b(10|\d[.,]\d)\s*(?:\/\s*10|de 10|out of 10)/i);
  return m ? paraNumero(m[1]) : null;
}

function qtdReviews(texto) {
  const m = limpar(texto).match(/(\d[\d.,]*)\s*(?:avaliaç(?:ões|ão)|comentários?|opini(?:ões|ão)|classificaç(?:ões|ão)|(?:\w+ )?reviews?|(?:\w+ )?ratings?)/i);
  return m ? Number(m[1].replace(/\D/g, '')) : null;
}
function estrelas(texto) {
  const t = limpar(texto);
  const m = t.match(/\b([1-5])(?:[.,]([05]))?\s*(?:-\s*)?(?:estrelas?|stars?|star\b)/i)
    || t.match(/\b([1-5])(?:[.,]([05]))?\s*(?:de|of|out of)\s*5\b/i);
  return m ? Number(`${m[1]}.${m[2] || 0}`) : null;
}

// Casa, apartamento, hostel e parecidos ficam de fora.
// Só palavras que não deixam dúvida: "house", "casa" e "villa" aparecem em nome de hotel de verdade.
const RESIDENCIA = /\b(apartamentos?|apartments?|apart|aptos?|apt|flats?|studios?|condos?|condominio|residencias?|residences?|(?:holiday|vacation) homes?|casa de temporada|chale|chalet|hostel|albergue|guest ?house|pousada|bed and breakfast|b&b|airbnb|lofts?|penthouse|homestay|serviced)\b/;
const TIPO_RESIDENCIA = /^(Apartment|House|SingleFamilyResidence|Residence|Hostel|BedAndBreakfast|VacationRental|Campground)$/;
function ehResidencia(nome, tipoLd) {
  if (tipoLd && [].concat(tipoLd).some((t) => TIPO_RESIDENCIA.test(t))) return true;
  const n = semAcento(limpar(nome).toLowerCase());
  return RESIDENCIA.test(n) && !/\b(hotel|resort|inn)\b/.test(n);
}

const CAFE = /caf[eé] da manh[ãa]|desjejum|pequeno[- ]almo[cç]o|breakfast|desayuno|petit[- ]d[eé]jeuner|fr[uü]hst[uü]ck|colazione|فطور|إفطار/i;
const LOCAL = /localiza[cç][ãa]o|bem localizado|location|located|perto d|pr[oó]ximo|close to|near |vista d|view of|nile view|ubicaci[oó]n/i;
const BOM = /\b(otim[oa]s?|excelentes?|maravilhos[oa]s?|bo[am]s?|delicios[oa]s?|perfeit[oa]s?|incrivel|incriveis|variad[oa]s?|fart[oa]s?|great|excellent|good|amazing|delicious|wonderful|fantastic|perfect|lovely|best|variety|nice|superb)\b/;
const RUIM = /\b(ruim|ruins|pessim[oa]s?|horrivel|fri[oa]s?|frac[oa]s?|pouca|limitad[oa]s?|repetitiv[oa]s?|decepcionante|deixa a desejar|bad|poor|terrible|awful|cold|limited|disappointing|worst|average|mediocre|bland|lacking|not (?:very |that |so )?(?:good|great|nice|tasty)|nao (?:e|era|foi|estava|gostei|tao)\b[^.!?]{0,12})\b/;

// 1 = elogio, -1 = crítica, 0 = neutro ou misturado. Olha só as frases do assunto.
function sentimento(texto, assunto) {
  const frases = limpar(texto).split(/[.!?\n]+/).filter((f) => assunto.test(f)).map((f) => semAcento(f.toLowerCase())).join('. ');
  const ruim = RUIM.test(frases);
  const bom = BOM.test(frases.replace(new RegExp(RUIM.source, 'g'), ' '));
  return bom === ruim ? 0 : bom ? 1 : -1;
}

module.exports = { limpar, paraNumero, valores, preco, precoTotal, nota, notaPertoDePalavra, qtdReviews, estrelas, ehResidencia, sentimento, CAFE, LOCAL };
