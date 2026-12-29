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

function lerLinha(linha, hoje, adultosPadrao) {
  const extras = { adultos: adultosPadrao, quartos: 1 };
  let noites = 0;
  let texto = linha
    .replace(/\b(adultos|quartos)\s*=\s*(\d+)/gi, (_, k, v) => { extras[k.toLowerCase()] = Number(v); return ' '; })
    .replace(/\b(\d+)\s*(?:noites?|diarias?|diárias?)(?=\s|$)/gi, (_, n) => { noites = Number(n); return ' '; });
  if (extras.adultos < 1 || extras.quartos < 1) throw new Error('adultos e quartos precisam ser pelo menos 1');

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
  if (!datas.length) throw new Error('faltou a data');
  if (datas[0] < hoje) throw new Error(`a data ${datas[0]} já passou`);

  if (tipo === 'voo') {
    if (siglas.length !== 2 || !siglas.every((p) => /^[a-z]{3}$/i.test(p))) {
      throw new Error('voo precisa de duas siglas de aeroporto, por exemplo: CNF GRU 15/02/2027');
    }
    if (datas[1] && datas[1] < datas[0]) throw new Error('a volta está antes da ida');
    return { tipo, origem: siglas[0].toUpperCase(), destino: siglas[1].toUpperCase(), ida: datas[0], volta: datas[1] || null, adultos: extras.adultos };
  }
  const cidade = palavras.join(' ');
  if (!cidade) throw new Error('faltou a cidade do hotel');
  const saida = datas[1] || somaDias(datas[0], noites || 1);
  if (saida <= datas[0]) throw new Error('a saída precisa ser depois da entrada');
  return { tipo, cidade, entrada: datas[0], saida, noites: noitesEntre(datas[0], saida), ...extras };
}

function lerEntrada(conteudo, { hoje = iso(new Date()), adultos = 1 } = {}) {
  const pesquisas = [];
  const erros = [];
  conteudo.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((bruta, i) => {
    const linha = bruta.replace(/#.*/, '').trim();
    if (!linha) return;
    try { pesquisas.push(lerLinha(linha, hoje, adultos)); } catch (e) { erros.push(`Linha ${i + 1} ("${linha}"): ${e.message}`); }
  });
  return { pesquisas, erros };
}

module.exports = { lerEntrada, semAcento, noitesEntre };
