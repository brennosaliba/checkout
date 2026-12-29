# Pesquisador de viagem (Linken Sphere)

Lê um `viagens.txt` com cidades e voos, pesquisa em **Booking**, **Expedia**
(.com.br e .com), **Hotels.com**, **Agoda**, **Priceline** e, para voos,
**Skyscanner**, usando sessões do
Linken Sphere e gera um **relatório em PDF** dizendo qual hotel vale mais a
pena em cada cidade: fotos, endereço, nota e reviews em cada site, o que os
hóspedes falam do café da manhã e da localização, o melhor preço e em qual
site e data ele aparece.

Filtros dos hotéis:

- só hotel (apartamento, residência, hostel e parecidos ficam de fora)
- 4 estrelas ou mais (dá para aceitar 3 estrelas com nota alta, veja abaixo)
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
Nova York
Paris 3 noites
Cairo agora
Lisboa 10/03/2027 14/03/2027 quartos=2
CNF GRU 15/02/2027
London Madrid qualquer data fevereiro 2027
```

- **Cidade sem data** = data flexível. O script testa 6 períodos de 2 noites
  espalhados pelos próximos 30 dias (caindo em dias da semana diferentes) e
  fica com o mais barato de cada hotel. O relatório mostra o preço em cada
  período. `JANELAS`, `NOITES` e `DIAS` no `.env` mudam isso; `JANELAS=29`
  testa todas as datas, mas demora bem mais.
- **Cidade com data** = só aquela data (`agora`, `hoje`, `amanha`, `15/02`).
- **Voo com data**: origem, destino, ida e, se quiser, volta. Pesquisa no
  Skyscanner, Booking e Expedia.
- **Voo em qualquer data**: `CNF GRU janeiro 2027` ou `London Madrid fev 2027`
  (só ida). O script lê o calendário do mês no Skyscanner, que mostra o menor
  preço de cada dia, e nos 2 dias mais baratos (`DIAS_VOO`) abre a busca
  completa em todos os sites. Origem e destino podem ser a sigla do aeroporto
  ou o nome de uma cidade grande; se ele não reconhecer a cidade, use a sigla.
- **`estrelas=3`** na linha (ex.: `Nova York estrelas=3`) aceita 3 estrelas
  naquela cidade, mas só com nota 8,5 ou mais (`NOTA_MIN_ECONOMICO`). Para
  valer em todas, mude `MIN_ESTRELAS` no `.env`.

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

- **Sites:** `SITES` no `.env` liga e desliga cada um. Booking, Expedia e
  Hotels.com têm leitor próprio. Agoda e Priceline usam um leitor mais
  genérico e costumam mostrar a diária sem impostos: esse preço sai marcado
  com `*` e não é tratado como "o mais barato" quando existe um total de
  verdade em outro site. Nesses dois, um hotel só entra se as estrelas
  aparecerem na página ou se outro site confirmar que é o mesmo hotel.
- **Moeda:** Expedia.com e Priceline vêm em dólar. O script converte pela
  cotação do dia (marcado com `≈`) e mostra o valor original ao lado. O cartão
  pode cobrar outra taxa e IOF.

- A navegação é em ritmo de gente: rola a página aos poucos e faz pausas
  variadas entre uma página e outra. Cinco cidades flexíveis em seis sites dão umas 180
  buscas, então vale usar várias sessões.
- Se um site pedir verificação (captcha), o script avisa em qual sessão e
  espera você resolver na janela. Ele não tenta burlar.
- Os sites mudam o layout de vez em quando. Se uma busca não trouxer nada, o
  relatório avisa e a tela que apareceu fica salva em `relatorios/debug/`.
  Os seletores ficam em `src/booking.js` e `src/expedia.js` (este serve
  também para o Hotels.com, que usa a mesma plataforma).
- Um hotel só é tratado como o mesmo entre os sites quando o nome bate bem.
  Na dúvida ele aparece separado, para não comparar preço de hotéis diferentes.
- A nota do café vem dos comentários que o script conseguiu ler (algumas
  dezenas por hotel), então vale como indicação, não como estatística.
- Preço: Booking com impostos somados; Expedia e Hotels.com pelo "total" da
  lista. Para comparar, os três precisam estar na mesma moeda: por isso o
  padrão são os sites brasileiros (`EXPEDIA_URL` e `HOTELS_URL` no `.env`).
  Confira o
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
