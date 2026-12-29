// Lê o txt de pesquisas.
const semAcento = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function somaDias(dataIso, n) {
  const [a, m, d] = dataIso.split('-').map(Number);
  return iso(new Date(a, m - 1, d + n));
}
function noitesEntre(a, b) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

// Devolve a data em ISO, ou null se a palavra não for uma data.
function lerData(palavra, hoje) {
  const p = semAcento(palavra.toLowerCase());
  if (p === 'hoje' || p === 'agora') return hoje;
  if (p === 'amanha') return somaDias(hoje, 1);
  let a, m, d;
  let r = p.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (r) [a, m, d] = r.slice(1).map(Number);
  else {
    r = p.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/);
    if (!r) return null;
    [d, m, a] = [Number(r[1]), Number(r[2]), r[3] ? Number(r[3]) : 0];
    if (a && a < 100) a += 2000;
  }
  const semAno = !a;
  if (semAno) a = Number(hoje.slice(0, 4));
  const monta = (ano) => {
    const dt = new Date(ano, m - 1, d);
    if (dt.getMonth() !== m - 1 || dt.getDate() !== d) throw new Error(`data inválida "${palavra}"`);
    return iso(dt);
  };
  let res = monta(a);
  if (semAno && res < hoje) res = monta(a + 1);
  return res;
}

// Janelas de N noites espalhadas pelo período. Com poucas janelas o passo não é múltiplo de 7,
// então os dias da semana variam (seg-qua, sáb-seg, qui-sáb...).
function gerarJanelas(inicio, noites, quantas, dias) {
  const total = Math.max(1, dias - noites + 1);
  const n = Math.max(1, Math.min(quantas, total));
  const passos = n === 1 ? [0] : Array.from({ length: n }, (_, i) => Math.round((i * (total - 1)) / (n - 1)));
  return [...new Set(passos)].map((d) => ({ entrada: somaDias(inicio, d), saida: somaDias(inicio, d + noites) }));
}

function lerLinha(linha, hoje, op) {
  const extras = { adultos: op.adultos, quartos: 1 };
  let noites = 0;
  let flex = false;
  let texto = linha
    .replace(/\b(adultos|quartos|estrelas)\s*=\s*(\d+)/gi, (_, k, v) => { extras[k.toLowerCase()] = Number(v); return ' '; })
    .replace(/(^|\s)(\d+)\s*(?:noites?|di[aá]rias?|dias?)(?=\s|$)/gi, (_, e, n) => { noites = Number(n); return ' '; })
    .replace(/(^|\s)(flex|flex[ií]vel|qualquer data)(?=\s|$)/gi, () => { flex = true; return ' '; });
  if (extras.adultos < 1 || extras.quartos < 1) throw new Error('adultos e quartos precisam ser pelo menos 1');
  if (extras.estrelas != null && (extras.estrelas < 1 || extras.estrelas > 5)) throw new Error('estrelas vai de 1 a 5');

  let tipo = null;
  texto = texto.trim().replace(/^(voos?|vôos?|hot[eé]l|hot[eé]is)\b[\s:;-]*/i, (m) => {
    tipo = /^v/i.test(m) ? 'voo' : 'hotel';
    return '';
  });

  const datas = [];
  const palavras = [];
  for (const p of texto.split(/[\s,;]+/).filter(Boolean)) {
    const d = lerData(p, hoje);
    if (d) datas.push(d); else palavras.push(p);
  }
  // Duas siglas de 3 letras ou "voo" na frente: é voo.
  const siglas = palavras.filter((p) => !/^(-|>|->|x|para|pra|a|e)$/i.test(p));
  if (!tipo) tipo = siglas.length === 2 && siglas.every((p) => /^[a-z]{3}$/i.test(p)) ? 'voo' : 'hotel';

  if (datas.length > 2) throw new Error('tem mais de duas datas na linha');
  if (datas[0] && datas[0] < hoje) throw new Error(`a data ${datas[0]} já passou`);

  if (tipo === 'voo') {
    if (!datas.length) throw new Error('faltou a data');
    if (siglas.length !== 2 || !siglas.every((p) => /^[a-z]{3}$/i.test(p))) {
      throw new Error('voo precisa de duas siglas de aeroporto, por exemplo: CNF GRU 15/02/2027');
    }
    if (datas[1] && datas[1] < datas[0]) throw new Error('a volta está antes da ida');
    return { tipo, origem: siglas[0].toUpperCase(), destino: siglas[1].toUpperCase(), ida: datas[0], volta: datas[1] || null, adultos: extras.adultos };
  }
  const cidade = palavras.join(' ');
  if (!cidade) throw new Error('faltou a cidade do hotel');
  noites = noites || op.noites;
  // Hotel sem data (ou com "flex"): procura a janela mais barata no período.
  if (flex || !datas.length) {
    if (datas.length > 1) throw new Error('com "flex" use no máximo uma data (o começo do período)');
    const janelas = gerarJanelas(datas[0] || somaDias(hoje, 1), noites, op.janelas, op.dias);
    return { tipo, cidade, flex: true, janelas, entrada: janelas[0].entrada, saida: janelas[janelas.length - 1].saida, noites, ...extras };
  }
  const saida = datas[1] || somaDias(datas[0], noites);
  if (saida <= datas[0]) throw new Error('a saída precisa ser depois da entrada');
  return { tipo, cidade, flex: false, janelas: [{ entrada: datas[0], saida }], entrada: datas[0], saida, noites: noitesEntre(datas[0], saida), ...extras };
}

function lerEntrada(conteudo, { hoje = iso(new Date()), adultos = 1, noites = 2, janelas = 6, dias = 30 } = {}) {
  const pesquisas = [];
  const erros = [];
  conteudo.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((bruta, i) => {
    const linha = bruta.replace(/#.*/, '').trim();
    if (!linha) return;
    try { pesquisas.push(lerLinha(linha, hoje, { adultos, noites, janelas, dias })); } catch (e) { erros.push(`Linha ${i + 1} ("${linha}"): ${e.message}`); }
  });
  return { pesquisas, erros };
}

module.exports = { lerEntrada, gerarJanelas, semAcento, noitesEntre };
