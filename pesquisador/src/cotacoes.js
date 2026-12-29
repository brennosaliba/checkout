// Converte preços para a moeda do relatório, para dar para comparar site em dólar com site em real.
function ler(texto) {
  // Aceita vírgula decimal ("USD=5,60"), então os pares são achados pelo formato, não pela vírgula.
  const par = /([A-Za-z]{3})\s*[=:]\s*(\d+(?:[.,]\d+)?)/g;
  const taxas = {};
  for (const m of texto.matchAll(par)) taxas[m[1].toUpperCase()] = Number(m[2].replace(',', '.'));
  const sobra = texto.replace(par, '').replace(/[,;\s]/g, '');
  if (sobra || !Object.keys(taxas).length) throw new Error(`COTACOES no .env: não entendi "${sobra || texto}". Exemplo: COTACOES=USD=5.60,EUR=6.10`);
  return taxas;
}

// Devolve { USD: 5.6, ... } = quanto vale 1 unidade na moeda do relatório.
async function carregar(cfg) {
  if (cfg.cotacoes) return { taxas: ler(cfg.cotacoes), fonte: 'definida no .env' };
  try {
    const r = await fetch(`https://open.er-api.com/v6/latest/${cfg.moeda}`, { signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    if (!r.ok || j.result !== 'success') throw new Error(`resposta ${r.status}`);
    const taxas = {};
    for (const [moeda, v] of Object.entries(j.rates)) if (v > 0) taxas[moeda] = 1 / v;
    return { taxas, fonte: 'open.er-api.com, cotação do dia' };
  } catch (e) {
    return { taxas: {}, fonte: null, erro: `Não consegui buscar a cotação (${e.cause?.code || e.message}). Preços em outra moeda ficaram sem comparar. Para resolver, ponha no .env: COTACOES=USD=5.60` };
  }
}

function converter(preco, cfg, taxas, usadas) {
  if (!preco || preco.moeda === cfg.moeda) return preco;
  const taxa = taxas[preco.moeda];
  if (!taxa) return preco;
  usadas?.add(preco.moeda);
  return { moeda: cfg.moeda, valor: Math.round(preco.valor * taxa), estimado: preco.estimado, original: { moeda: preco.moeda, valor: preco.valor } };
}
module.exports = { carregar, converter, ler };
