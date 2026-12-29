# Pesquisador de viagem (Linken Sphere)

Lê um `viagens.txt` com voos e hotéis, pesquisa no **Booking** e na **Expedia**
usando sessões do Linken Sphere e gera um **relatório em PDF** com os melhores
hotéis: fotos, endereço, nota e quantidade de reviews em cada site, o que os
hóspedes falam do café da manhã e da localização, e em qual site sai mais barato.

Filtros dos hotéis:

- só hotel (apartamento, residência, hostel e parecidos ficam de fora)
- 4 estrelas ou mais
- mínimo de 300 reviews em cada site

## Instalação

Precisa de [Node.js 18+](https://nodejs.org) e do Linken Sphere 2 com a API
local ligada (Preferences > Api port; a API depende do seu plano).

```bash
cd pesquisador
npm install
copy .env.example .env    # Windows  (no Linux/Mac: cp .env.example .env)
```

Confira no `.env` se `LS_API_URL` está com a mesma porta do Linken Sphere.

## O arquivo viagens.txt

Uma pesquisa por linha:

```
CNF GRU 15/02/2027
CNF GRU 15/02/2027 20/02/2027 adultos=2
HOTEL Cairo agora 3 noites
HOTEL Lisboa 10/03/2027 14/03/2027 quartos=2
```

- Voo: origem, destino, ida e, se quiser, volta.
- Hotel: cidade, entrada e saída (ou `3 noites`; sem nada, 1 noite).
- Datas: `15/02/2027`, `15/02`, `hoje`, `agora`, `amanha`.

## Rodando

```bash
npm start
```

O script lista as sessões do Linken Sphere e pergunta quais usar:

```
Sessões disponíveis:
   1. Conta A
   2. Conta B
   3. Conta C  (em uso: running)

Quais usar? (ex.: 1  ou  1,3  ou  2-4  ou  todas):
```

Com mais de uma sessão as pesquisas são divididas entre elas e rodam em
paralelo. Para não perguntar toda vez, preencha `LS_SESSION` no `.env` (um
nome, vários separados por vírgula, ou `todas`). As sessões precisam estar
paradas e ser de navegador Chromium. No fim o script fecha todas.

Para usar outro arquivo: `npm start -- outro.txt`.

O PDF sai em `relatorios/`, junto com uma cópia em HTML.

## Bom saber

- Se um site pedir verificação (captcha), o script avisa em qual sessão e
  espera você resolver na janela. Ele não tenta burlar.
- Os sites mudam o layout de vez em quando. Se uma busca não trouxer nada, o
  relatório avisa e a tela que apareceu fica salva em `relatorios/debug/`.
  Os seletores ficam em `src/booking.js` e `src/expedia.js`.
- Um hotel só é tratado como o mesmo nos dois sites quando o nome bate bem.
  Na dúvida ele aparece separado, para não comparar preço de hotéis diferentes.
- A nota do café vem dos comentários que o script conseguiu ler (algumas
  dezenas por hotel), então vale como indicação, não como estatística.
- Preço: Booking com impostos somados; Expedia pelo "total" da lista. Confira o
  valor final antes de reservar.
- O PDF é gerado pelo Edge ou Chrome instalado no computador.
- Ajustes (estrelas, mínimo de reviews, quantos hotéis, moeda) ficam no `.env`.

## Testes

```bash
npm test
```

```bash
node test/simulacao.js
```

O segundo faz um ensaio completo sem internet, com um Linken Sphere e sites de
mentira. Serve para conferir o fluxo, não os sites reais.
