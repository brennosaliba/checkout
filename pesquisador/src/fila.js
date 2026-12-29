// Divide o trabalho entre as sessões abertas: cada tarefa pega a primeira que estiver livre.
class Fila {
  constructor(navs) { this.livres = [...navs]; this.espera = []; }

  async usar(tarefa) {
    const nav = this.livres.shift() ?? (await new Promise((ok) => this.espera.push(ok)));
    try { return await tarefa(nav); } finally {
      const proximo = this.espera.shift();
      if (proximo) proximo(nav); else this.livres.push(nav);
    }
  }
}
module.exports = { Fila };
