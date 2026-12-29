// Cliente da API local do Linken Sphere 2.
const readline = require('readline');
const LIVRE = ['stopped', 'imported'];
const livre = (s) => !s.status || LIVRE.includes(s.status);

// Transforma "1,3", "2-4", "todas" ou nomes/UUIDs na lista de sessões escolhidas.
function resolverEscolha(lista, texto) {
  const itens = texto.split(',').map((t) => t.trim()).filter(Boolean);
  if (!itens.length) throw new Error('nenhuma sessão escolhida');
  if (itens.length === 1 && /^(todas|todos|all|\*)$/i.test(itens[0])) {
    const livres = lista.filter(livre);
    if (!livres.length) throw new Error('todas as sessões estão em uso');
    return livres;
  }
  const escolhidas = [];
  for (const item of itens) {
    const porNome = lista.filter((s) => s.uuid === item || s.name === item);
    if (porNome.length > 1) throw new Error(`tem mais de uma sessão chamada "${item}", use o número ou o UUID`);
    let achadas = porNome;
    const faixa = item.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!achadas.length && faixa) {
      const [de, ate] = [Number(faixa[1]), Number(faixa[2] || faixa[1])];
      if (de < 1 || ate > lista.length || de > ate) throw new Error(`"${item}" está fora da lista (1 a ${lista.length})`);
      achadas = lista.slice(de - 1, ate);
    }
    if (!achadas.length) throw new Error(`não achei a sessão "${item}"`);
    for (const s of achadas) {
      if (!livre(s)) throw new Error(`a sessão "${s.name}" está em uso (${s.status}). Feche ela no Linken Sphere ou escolha outra`);
      if (!escolhidas.includes(s)) escolhidas.push(s);
    }
  }
  return escolhidas;
}

class Linken {
  constructor(apiUrl) { this.apiUrl = apiUrl; }

  async chamar(metodo, caminho, corpo) {
    let r;
    try {
      r = await fetch(this.apiUrl + caminho, {
        method: metodo,
        headers: corpo ? { 'Content-Type': 'application/json' } : {},
        body: corpo ? JSON.stringify(corpo) : undefined,
        signal: AbortSignal.timeout(120000),
      });
    } catch (e) {
      throw new Error(`Não consegui falar com o Linken Sphere em ${this.apiUrl} (${e.cause?.code || e.message}). Abra o programa e confira a porta em Preferences > Api port.`);
    }
    const texto = await r.text();
    if (!r.ok) throw new Error(`Linken Sphere respondeu ${r.status} em ${caminho}: ${texto.slice(0, 300)}`);
    try { return JSON.parse(texto); } catch { return texto; }
  }

  async listar() {
    const r = await this.chamar('GET', '/sessions');
    return Array.isArray(r) ? r : r.sessions || r.data || [];
  }

  // Usa o LS_SESSION do .env; sem ele, mostra as sessões e pergunta.
  async escolher(pedido) {
    const lista = await this.listar();
    if (!lista.length) throw new Error('Não tem nenhuma sessão na área de trabalho ativa do Linken Sphere.');
    const mostra = lista.map((s, i) => `  ${String(i + 1).padStart(2)}. ${s.name}${livre(s) ? '' : `  (em uso: ${s.status})`}`).join('\n');
    if (pedido) {
      try { return resolverEscolha(lista, pedido); } catch (e) { throw new Error(`LS_SESSION: ${e.message}.\nSessões disponíveis:\n${mostra}`); }
    }
    if (!process.stdin.isTTY) throw new Error(`Defina LS_SESSION no .env (nomes separados por vírgula, ou "todas"). Sessões disponíveis:\n${mostra}`);
    console.log(`Sessões disponíveis:\n${mostra}`);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      for (;;) {
        const resp = await new Promise((ok) => rl.question('\nQuais usar? (ex.: 1  ou  1,3  ou  2-4  ou  todas): ', ok));
        try { return resolverEscolha(lista, resp); } catch (e) { console.log(`  ${e.message}.`); }
      }
    } finally { rl.close(); }
  }

  async iniciar(sessao) {
    const r = await this.chamar('POST', '/sessions/start', { uuid: sessao.uuid, headless: false });
    // A porta que vale é a que a API devolve. Sessão Safari vem sem porta.
    const porta = Number(r.debug_port);
    if (!porta) {
      await this.parar(sessao).catch(() => {});
      throw new Error('abriu sem debug_port. Use uma sessão com navegador Chromium (Chrome/Edge), não Safari');
    }
    return porta;
  }

  // O /sessions/start responde antes de o navegador terminar de abrir: espera a porta atender.
  async esperarNavegador(porta, limiteMs = 60000) {
    const fim = Date.now() + limiteMs;
    let erro = '';
    for (;;) {
      for (const host of ['127.0.0.1', 'localhost']) {
        try {
          const r = await fetch(`http://${host}:${porta}/json/version`, { signal: AbortSignal.timeout(3000) });
          if (r.ok) return `http://${host}:${porta}`;
          erro = `HTTP ${r.status}`;
        } catch (e) { erro = e.cause?.code || e.message; }
      }
      if (Date.now() > fim) throw new Error(`o navegador não respondeu na porta ${porta} em ${limiteMs / 1000}s (${erro})`);
      await new Promise((ok) => setTimeout(ok, 1000));
    }
  }

  parar(sessao) { return this.chamar('POST', '/sessions/stop', { uuid: sessao.uuid }); }
}
module.exports = { Linken, resolverEscolha };
