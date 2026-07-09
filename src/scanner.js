const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const OUTPUT_DIR = process.env.SCAN_OUTPUT_DIR || path.join(os.tmpdir(), 'whatsapp-scanner');
const SCAN_TIMEOUT_MS = parseInt(process.env.SCAN_TIMEOUT_MS || '180000', 10);

// Comandos padrão por sistema operacional. "{output}" é substituído pelo
// caminho do arquivo de saída. Pode ser sobrescrito via SCAN_COMMAND no .env.
function defaultCommand(format) {
  if (process.platform === 'win32') {
    // NAPS2 (https://www.naps2.com) precisa estar instalado.
    // Usa o perfil padrão do NAPS2; defina NAPS2_PROFILE para usar outro.
    const naps2 = process.env.NAPS2_PATH || 'C:\\Program Files\\NAPS2\\NAPS2.Console.exe';
    const profile = process.env.NAPS2_PROFILE ? ` -p "${process.env.NAPS2_PROFILE}"` : '';
    return `"${naps2}"${profile} -o "{output}" --force`;
  }
  // Linux/macOS via SANE (scanimage). Resolução 200 dpi é um bom equilíbrio.
  const fmt = format === 'pdf' ? 'pdf' : 'jpeg';
  return `scanimage --format=${fmt} --resolution 200 -o "{output}"`;
}

/**
 * Executa uma digitalização e retorna o caminho do arquivo gerado.
 * @param {'pdf'|'jpeg'} format
 * @returns {Promise<string>}
 */
function scan(format = 'pdf') {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const ext = format === 'pdf' ? 'pdf' : 'jpg';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outputPath = path.join(OUTPUT_DIR, `scan-${stamp}.${ext}`);

  const template = process.env.SCAN_COMMAND || defaultCommand(format);
  const command = template.replaceAll('{output}', outputPath);

  return new Promise((resolve, reject) => {
    console.log(`[scanner] executando: ${command}`);
    exec(command, { timeout: SCAN_TIMEOUT_MS, windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`Falha ao digitalizar: ${stderr || error.message}`));
        return;
      }
      if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
        reject(new Error('O scanner não gerou nenhum arquivo. Verifique se há papel no scanner e se ele está ligado.'));
        return;
      }
      resolve(outputPath);
    });
  });
}

module.exports = { scan, OUTPUT_DIR };
