const fs = require('fs');
const path = require('path');
const { limpar } = require('./texto');
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

class Navegador {
  constructor(contexto, cfg, nome = '') { this.contexto = contexto; this.cfg = cfg; this.nome = nome; }

  // Pausa entre uma página e outra para não martelar os sites.
  pausa() { return dormir(this.cfg.pausaMs * (0.7 + Math.random() * 0.8)); }

  async abrir(url) {
    const pagina = await this.contexto.newPage();
    try {
      await this.pausa();
      await pagina.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await this.verificacaoHumana(pagina);
      await this.cookies(pagina);
      return pagina;
    } catch (e) { await pagina.close().catch(() => {}); throw e; }
  }

  async bloqueada(pagina) {
    return pagina.evaluate(() => {
      const t = `${document.title}\n${(document.body?.innerText || '').slice(0, 1500)}`;
      const curta = (document.body?.innerText || '').length < 1500;
      return !!document.querySelector('#challenge-container, #px-captcha, iframe[src*="captcha-delivery"]')
        || (curta && /captcha|bot or not|robô|robot|verify (?:you|that you)|confirme que você|unusual (?:traffic|activity)|access denied/i.test(t));
    }).catch(() => false);
  }

  // Se o site pedir verificação, quem resolve é você, na janela aberta.
  async verificacaoHumana(pagina) {
    if (!(await this.bloqueada(pagina))) return;
    await dormir(Math.min(6000, this.cfg.esperaMs));
    if (!(await this.bloqueada(pagina))) return;
    await pagina.bringToFront().catch(() => {});
    console.log(`\n  >> O site pediu verificação. Resolva na janela da sessão "${this.nome}" (espero até 5 minutos).`);
    const fim = Date.now() + Math.min(300000, this.cfg.esperaMs * 10);
    while (Date.now() < fim) {
      await dormir(2000);
      if (!(await this.bloqueada(pagina))) { console.log(`  >> Sessão "${this.nome}" liberada, continuando.`); return; }
    }
    throw new Error('o site pediu verificação e ela não foi resolvida a tempo');
  }

  async cookies(pagina) {
    const b = pagina.locator('#onetrust-reject-all-handler, #onetrust-accept-btn-handler').first();
    if (await b.isVisible().catch(() => false)) await b.click({ timeout: 3000 }).catch(() => {});
  }

  // Desce a página aos poucos, como quem está lendo, em vez de pular direto para o fim.
  async rolar(pagina, telas = 6) {
    const rapido = this.cfg.pausaMs < 500;
    for (let i = 0; i < telas; i++) {
      const fim = await pagina.evaluate(() => window.innerHeight + window.scrollY >= document.body.scrollHeight - 50).catch(() => true);
      if (fim) break;
      await pagina.mouse.wheel(0, 450 + Math.random() * 500).catch(() => {});
      await dormir(rapido ? 20 : 250 + Math.random() * 650);
    }
    await dormir(Math.min(1200, this.cfg.pausaMs) * (0.5 + Math.random()));
  }

  // Espera a lista aparecer e rola até parar de crescer.
  async carregarLista(pagina, seletor, { maximo = 60, botaoMais } = {}) {
    await pagina.locator(seletor).first().waitFor({ timeout: this.cfg.esperaMs }).catch(() => {});
    await this.verificacaoHumana(pagina);
    let antes = -1;
    let parado = 0;
    for (let i = 0; i < 25 && parado < 2; i++) {
      const n = await pagina.locator(seletor).count();
      if (n >= maximo) break;
      parado = n === antes ? parado + 1 : 0;
      antes = n;
      if (!n && parado) break;
      await this.rolar(pagina);
      if (botaoMais) {
        const b = pagina.locator('button').filter({ hasText: botaoMais }).first();
        if (await b.isVisible().catch(() => false)) await b.click({ timeout: 3000 }).catch(() => {});
      }
    }
    return pagina.locator(seletor).count();
  }

  // Texto, link, foto e campos marcados (data-testid e afins) de cada elemento.
  async extrair(pagina, seletor) {
    return this.coletar(pagina, { seletor });
  }

  // Plano B quando o seletor do cartão não existe mais: acha os links de hotel e sobe
  // até o menor bloco que tem preço. Esse bloco é o cartão.
  async extrairPorLink(pagina, hrefRe) {
    return this.coletar(pagina, { href: hrefRe.source });
  }

  async coletar(pagina, opcoes) {
    const itens = await pagina.evaluate(({ seletor, href }) => {
      const ler = (el, link) => {
        const campos = {};
        for (const f of el.querySelectorAll('[data-testid],[data-test-id],[data-stid],[data-selenium],[data-element-name]')) {
          for (const at of ['data-testid', 'data-test-id', 'data-stid', 'data-selenium', 'data-element-name']) {
            const k = f.getAttribute(at);
            if (k && !(k in campos)) campos[k] = f.innerText || f.getAttribute('aria-label') || '';
          }
        }
        return {
          texto: el.innerText || '',
          rotulos: [...el.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label')).join('\n'),
          ocultos: [...el.querySelectorAll('.is-visually-hidden')].map((x) => x.textContent).join('\n'),
          titulo: el.querySelector('[data-testid="title"], h3')?.textContent || '',
          titulos: [...el.querySelectorAll('h2, h3, h4')].map((x) => x.textContent),
          link: link || el.querySelector('a[href]')?.href || el.closest('a[href]')?.href || '',
          foto: el.querySelector('img[src^="http"]')?.src || '',
          campos,
        };
      };
      if (seletor) return [...document.querySelectorAll(seletor)].map((el) => ler(el));
      const re = new RegExp(href, 'i');
      const moeda = /(R\$|US\$|\$|€|£|BRL|USD)\s*\d/;
      const [vistos, saida] = [new Set(), []];
      for (const a of document.querySelectorAll('a[href]')) {
        const chave = a.href.split('?')[0];
        if (!re.test(a.href) || vistos.has(chave)) continue;
        let el = a;
        for (let i = 0; i < 7 && el && !moeda.test(el.innerText || ''); i++) el = el.parentElement;
        if (!el || el === document.body || !moeda.test(el.innerText || '') || el.innerText.length > 2500 || vistos.has(el)) continue;
        vistos.add(chave); vistos.add(el);
        saida.push(ler(el, a.href));
      }
      return saida;
    }, opcoes);
    return itens.map((i) => ({ ...i, texto: limpar(i.texto), titulo: limpar(i.titulo) }));
  }

  async textos(pagina, seletor) {
    const r = await pagina.locator(seletor).evaluateAll((els) => els.map((e) => e.innerText || e.textContent || ''));
    return [...new Set(r.map(limpar).filter(Boolean))];
  }

  // Dados estruturados (schema.org) do hotel. Mudam bem menos que o layout.
  async dadosHotel(pagina) {
    const blocos = await pagina.locator('script[type="application/ld+json"]').evaluateAll((e) => e.map((x) => x.textContent)).catch(() => []);
    for (const b of blocos) {
      let j;
      try { j = JSON.parse(b); } catch { continue; }
      for (const o of [].concat(j).flatMap((x) => x?.['@graph'] || [x])) {
        if (o && o.name && (o.aggregateRating || o.address)) {
          const e = o.address;
          const nota = Number(o.aggregateRating?.ratingValue);
          const base = Number(o.aggregateRating?.bestRating) || (nota > 5 ? 10 : null);
          return {
            tipo: o['@type'],
            endereco: typeof e === 'string' ? e : e ? [...new Set([e.streetAddress, e.addressLocality, e.postalCode, typeof e.addressCountry === 'object' ? e.addressCountry?.name : e.addressCountry].filter(Boolean))].join(', ') : '',
            nota: nota && base ? Math.round((nota / base) * 100) / 10 : null,
            reviews: Number(o.aggregateRating?.reviewCount || o.aggregateRating?.ratingCount) || null,
            estrelas: Number(o.starRating?.ratingValue ?? o.starRating) || null,
            fotos: [].concat(o.image || []).map((x) => (typeof x === 'string' ? x : x?.url)).filter(Boolean),
            textos: [].concat(o.review || []).map((r) => limpar(r?.reviewBody || r?.description || '')).filter(Boolean),
          };
        }
      }
    }
    return { fotos: [], textos: [] };
  }

  // Baixa pela própria sessão, para usar a mesma conexão do navegador.
  async baixarFoto(url) {
    const pagina = await this.contexto.newPage();
    try {
      const r = await pagina.goto(url, { timeout: 20000 });
      const tipo = r?.headers()['content-type'] || '';
      if (!r?.ok() || !tipo.startsWith('image/')) return null;
      return `data:${tipo.split(';')[0]};base64,${(await r.body()).toString('base64')}`;
    } catch { return null; } finally { await pagina.close().catch(() => {}); }
  }

  // Quando não acha nada, guarda a tela para dar para ver o que o site mostrou.
  async guardarTela(pagina, nome) {
    const pasta = path.join(this.cfg.saida, 'debug');
    fs.mkdirSync(pasta, { recursive: true });
    const base = path.join(pasta, `${nome}-${Date.now()}`);
    await pagina.screenshot({ path: `${base}.png` }).catch(() => {});
    fs.writeFileSync(`${base}.html`, await pagina.content().catch(() => ''));
    return `${base}.png`;
  }
}
module.exports = { Navegador, dormir };
