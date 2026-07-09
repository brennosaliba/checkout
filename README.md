# 🖨️ Scanner por WhatsApp

Use o scanner do seu computador **sem precisar desbloquear a tela**: mande uma
mensagem no WhatsApp e receba o documento digitalizado de volta, em PDF ou foto.

O bot roda em segundo plano no computador. Processos em segundo plano
continuam funcionando normalmente com a tela bloqueada — então basta deixar o
bot rodando, bloquear o computador e comandar tudo pelo celular.

## Como funciona

1. Você manda **"escanear"** para o próprio número (ou de outro celular autorizado).
2. O bot aciona o scanner conectado ao computador.
3. O bot te devolve o arquivo (PDF ou JPG) na própria conversa do WhatsApp.

Comandos disponíveis:

| Comando         | O que faz                          |
| --------------- | ---------------------------------- |
| `escanear`      | Digitaliza e envia como **PDF**    |
| `escanear foto` | Digitaliza e envia como **JPG**    |
| `status`        | Confere se o bot está no ar        |
| `ajuda`         | Lista os comandos                  |

Só os números listados em `ALLOWED_NUMBERS` conseguem usar o bot — mensagens
de qualquer outra pessoa são ignoradas.

## Requisitos

- [Node.js 18+](https://nodejs.org)
- Scanner instalado e funcionando no computador
- **Windows:** [NAPS2](https://www.naps2.com) (gratuito) — o bot usa o
  `NAPS2.Console.exe` para acionar o scanner
- **Linux:** SANE (`sudo apt install sane-utils`) — o bot usa o `scanimage`

## Instalação

```bash
git clone <este-repositorio>
cd checkout
npm install
copy .env.example .env    # Windows  (no Linux: cp .env.example .env)
```

Edite o arquivo `.env` e coloque seu número com DDI e DDD, só dígitos:

```
ALLOWED_NUMBERS=5511999999999
```

### Windows: configure o NAPS2 uma vez

1. Instale o NAPS2 e abra o programa.
2. Clique em **Perfis** → **Novo** e configure seu scanner (dispositivo,
   colorido/PB, resolução). Marque como padrão.
3. Feche o NAPS2. Se você deu um nome ao perfil, coloque-o no `.env`
   (`NAPS2_PROFILE=Nome do Perfil`).

### Primeira execução (parear com o WhatsApp)

```bash
npm start
```

Vai aparecer um **QR code no terminal**. No celular, abra o WhatsApp →
**Configurações → Dispositivos conectados → Conectar dispositivo** e escaneie
o QR code — igual ao WhatsApp Web. Isso só precisa ser feito **uma vez**; a
sessão fica salva na pasta `.wwebjs_auth`.

Quando aparecer `✅ Bot conectado ao WhatsApp`, mande `status` para o número
conectado e confira a resposta. Depois teste `escanear` com um papel no scanner.

## Deixando rodando com a tela bloqueada

O ponto principal: **bloquear a tela (Win+L) não fecha os programas** — eles
continuam rodando. Você só precisa garantir que o bot inicie junto com o
computador e continue rodando em segundo plano.

### Windows (recomendado: Agendador de Tarefas)

1. Abra o **Agendador de Tarefas** (`taskschd.msc`).
2. **Criar Tarefa** (não "tarefa básica") e configure:
   - **Geral:** nome `WhatsApp Scanner`; marque **"Executar estando o usuário
     conectado ou não"** e **"Oculto"**.
   - **Disparadores:** Novo → **"Ao fazer logon"** (do seu usuário).
   - **Ações:** Novo → Programa: `node`; Argumentos: `src\index.js`;
     **Iniciar em:** a pasta do projeto (ex.: `C:\Users\voce\checkout`).
   - **Condições:** desmarque "Iniciar a tarefa somente se o computador
     estiver ligado à rede elétrica" (se for notebook).
   - **Configurações:** marque "Reiniciar a tarefa se ela falhar".
3. Importante: nas **Opções de Energia** do Windows, impeça que o computador
   **suspenda** (suspensão desliga o USB e o scanner para de responder).
   Desligar só o monitor não tem problema.

Alternativa mais simples: instale o [pm2](https://pm2.keymetrics.io):

```bash
npm install -g pm2
pm2 start src/index.js --name whatsapp-scanner
pm2 save
```

### Linux (systemd)

Crie `/etc/systemd/system/whatsapp-scanner.service`:

```ini
[Unit]
Description=Scanner por WhatsApp
After=network-online.target

[Service]
Type=simple
User=SEU_USUARIO
WorkingDirectory=/caminho/para/checkout
ExecStart=/usr/bin/node src/index.js
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now whatsapp-scanner
```

## Dicas e solução de problemas

- **"O scanner não gerou nenhum arquivo"** — confira se o scanner está ligado,
  com papel, e se o NAPS2 (ou `scanimage -L` no Linux) consegue digitalizar
  manualmente com o mesmo perfil.
- **Bot parou depois de um tempo** — o computador provavelmente entrou em
  suspensão. Desative a suspensão automática (pode manter o desligamento do
  monitor).
- **Trocar o formato/resolução** — no Windows, edite o perfil no NAPS2; no
  Linux, ajuste o `SCAN_COMMAND` no `.env`.
- **Vários papéis de uma vez** — se seu scanner tem alimentador (ADF), crie um
  perfil no NAPS2 usando o alimentador; o PDF sai com todas as páginas.
- **Segurança** — o bot só obedece aos números do `ALLOWED_NUMBERS` e a sessão
  do WhatsApp fica salva apenas no seu computador (pasta `.wwebjs_auth`, que
  está no `.gitignore`). Para desconectar, remova o dispositivo em
  "Dispositivos conectados" no celular.
