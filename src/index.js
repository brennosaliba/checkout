require('dotenv').config();

const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const { scan } = require('./scanner');

// Números autorizados a comandar o scanner (somente dígitos, com DDI).
// Ex.: ALLOWED_NUMBERS=5511999999999,5511888888888
const allowedNumbers = (process.env.ALLOWED_NUMBERS || '')
  .split(',')
  .map((n) => n.replace(/\D/g, ''))
  .filter(Boolean);

if (allowedNumbers.length === 0) {
  console.warn(
    'AVISO: ALLOWED_NUMBERS não está definido no .env — o bot vai ignorar todas as mensagens.\n' +
      'Defina ALLOWED_NUMBERS com seu número (ex.: 5511999999999) para poder usar os comandos.'
  );
}

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: process.env.SESSION_DIR || '.wwebjs_auth' }),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  },
});

let scanning = false;

client.on('qr', (qr) => {
  console.log('\nEscaneie o QR code abaixo com o WhatsApp do celular');
  console.log('(WhatsApp > Configurações > Dispositivos conectados > Conectar dispositivo):\n');
  qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
  console.log('✅ Bot conectado ao WhatsApp. Pode bloquear a tela do computador — continuo rodando em segundo plano.');
});

client.on('disconnected', (reason) => {
  console.error(`Desconectado do WhatsApp: ${reason}. Tentando reconectar em 10s...`);
  setTimeout(() => client.initialize(), 10_000);
});

const HELP_TEXT = [
  '🖨️ *Scanner por WhatsApp*',
  '',
  '*escanear* — digitaliza e envia como PDF',
  '*escanear foto* — digitaliza e envia como imagem (JPG)',
  '*status* — verifica se o bot está no ar',
  '*ajuda* — mostra esta mensagem',
].join('\n');

function isAuthorized(msg) {
  // msg.from tem o formato "5511999999999@c.us"
  const number = msg.from.split('@')[0].replace(/\D/g, '');
  return allowedNumbers.includes(number);
}

client.on('message', async (msg) => {
  if (!isAuthorized(msg)) return;

  const text = msg.body.trim().toLowerCase();

  if (text === 'ajuda' || text === 'help' || text === '/ajuda') {
    await msg.reply(HELP_TEXT);
    return;
  }

  if (text === 'status' || text === 'ping') {
    await msg.reply('✅ Estou no ar e pronto para escanear.');
    return;
  }

  if (text === 'escanear' || text === 'scan' || text === 'escanear foto' || text === 'scan foto') {
    if (scanning) {
      await msg.reply('⏳ Já existe uma digitalização em andamento, aguarde ela terminar.');
      return;
    }

    const format = text.endsWith('foto') ? 'jpeg' : 'pdf';
    scanning = true;
    try {
      await msg.reply('🖨️ Digitalizando... isso pode levar alguns segundos.');
      const filePath = await scan(format);
      const media = MessageMedia.fromFilePath(filePath);
      await client.sendMessage(msg.from, media, { caption: '📄 Aqui está o seu documento digitalizado.' });
      // Remove o arquivo local depois de enviar, para não acumular lixo.
      if (process.env.KEEP_FILES !== 'true') {
        fs.unlink(filePath, () => {});
      }
    } catch (err) {
      console.error('[scanner] erro:', err);
      await msg.reply(`❌ ${err.message}`);
    } finally {
      scanning = false;
    }
  }
});

console.log('Iniciando o bot... (a primeira vez pode demorar enquanto o navegador interno abre)');
client.initialize();
