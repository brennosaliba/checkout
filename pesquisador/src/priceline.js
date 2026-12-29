const { criar } = require('./generico');
const ymd = (d) => d.replace(/-/g, '');
const ids = new Map();

// A busca da Priceline usa um código numérico da cidade. Tenta pelo nome; se o site não
// trocar pelo código sozinho, digita a cidade no formulário e pega o código do endereço.
async function codigoCidade(nav, p, cfg) {
  const base = cfg.pricelineUrl;
  const achar = (url) => url.match(/\/relax\/in\/(\d+)\b/)?.[1];
  const pagina = await nav.abrir(`${base}/relax/in/${encodeURIComponent(p.cidade)}/from/${ymd(p.entrada)}/to/${ymd(p.saida)}/rooms/${p.quartos}`);
  try {
    await pagina.waitForURL(/\/relax\/in\/\d+/, { timeout: 8000 }).catch(() => {});
    if (achar(pagina.url())) return achar(pagina.url());
    if (await pagina.locator('a[href*="/relax/at/"]').count()) return encodeURIComponent(p.cidade);
    await pagina.goto(`${base}/hotels/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await nav.verificacaoHumana(pagina);
    const campo = pagina.locator('input[name="endLocation"], [data-testid*="endLocation"] input, input[placeholder*="Where"], input[placeholder*="Onde"]').first();
    await campo.click({ timeout: 10000 });
    await campo.pressSequentially(p.cidade, { delay: 90 });
    await pagina.waitForTimeout(2500);
    await pagina.keyboard.press('ArrowDown');
    await pagina.keyboard.press('Enter');
    await pagina.locator('button[type="submit"]').first().click({ timeout: 5000 }).catch(() => {});
    await pagina.waitForURL(/\/relax\/in\/\d+/, { timeout: 25000 });
    return achar(pagina.url());
  } catch (e) {
    throw new Error(`não consegui achar a cidade "${p.cidade}" na Priceline (${e.message.split('\n')[0]}; veja ${await nav.guardarTela(pagina, 'priceline-cidade')})`);
  } finally { await pagina.close().catch(() => {}); }
}

module.exports = criar({
  nome: 'Priceline',
  chave: 'priceline',
  cartao: '[data-testid="HTL_NEW_LISTING_CARD_RESP"], [data-testid*="LISTING_CARD"]',
  hrefHotel: /\/relax\/at\/\d+/,
  campoNome: ['HTL_NEW_LISTING_CARD_NAME', 'LISTING_CARD_NAME'],
  seletoresReview: ['[data-testid*="REVIEW_TEXT"]', '[data-testid*="review-text"]'],
  urlBusca: async (nav, p, cfg) => {
    // Uma descoberta por cidade, mesmo com várias datas em paralelo.
    if (!ids.has(p.cidade)) ids.set(p.cidade, codigoCidade(nav, p, cfg));
    const id = await ids.get(p.cidade);
    return `${cfg.pricelineUrl}/relax/in/${id}/from/${ymd(p.entrada)}/to/${ymd(p.saida)}/rooms/${p.quartos}/adults/${p.adultos}`;
  },
});
