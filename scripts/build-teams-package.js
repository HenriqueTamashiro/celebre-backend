/**
 * Gera o pacote do app do Teams (.zip com manifest.json + color.png + outline.png).
 *
 *   npm run teams:package -- celebre.minhaempresa.com.br
 *     → teams-app/build/celebre-celebre.minhaempresa.com.br.zip
 *
 *   npm run teams:package -- xk6zkhh9-3000.brs.devtunnels.ms dev
 *     → teams-app/build/celebre-dev.zip   (2º argumento opcional = rótulo do arquivo)
 *
 * De onde vem cada valor do manifest:
 *   {{BOT_ID}}          → BOT_ID do .env (o mesmo App ID do Azure Bot)
 *   {{DOMINIO_PUBLICO}} → 1º argumento (só o host, sem https:// e sem /api/messages)
 *   {{NOME_DA_EMPRESA}} → TEAMS_APP_DEVELOPER_NAME (variável de ambiente ou .env)
 *
 * O endpoint /api/messages NÃO vai no manifest: ele fica no recurso Azure Bot
 * (Configuração → Messaging endpoint). O manifest só diz ao Teams qual bot abrir.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const projectRoot = path.resolve(__dirname, '..');
const appDir = path.join(projectRoot, 'teams-app');
const buildDir = path.join(appDir, 'build');

function fail(message) {
  process.stderr.write(`\n${message}\n\n`);
  process.exit(1);
}

/** Lê o .env sem sobrescrever o que já veio do ambiente. */
function loadEnv() {
  const envPath = path.join(projectRoot, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
}

function readDomain() {
  const raw = (process.argv[2] || process.env.TEAMS_APP_DOMAIN || '').trim();
  if (!raw) {
    fail(
      'Informe o domínio público do backend (HTTPS):\n' +
        '  npm run teams:package -- celebre.minhaempresa.com.br',
    );
  }
  // Aceita "https://host/qualquer/coisa" e fica só com o host.
  const host = raw.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) {
    fail(`Domínio inválido: "${raw}". Use só o host, ex.: celebre.minhaempresa.com.br`);
  }
  return host;
}

function readPngSize(file) {
  const buffer = fs.readFileSync(file);
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), buffer };
}

function readIcon(name, size) {
  const file = path.join(appDir, name);
  if (!fs.existsSync(file)) fail(`Ícone não encontrado: teams-app/${name}`);
  const { width, height, buffer } = readPngSize(file);
  if (width !== size || height !== size) {
    fail(`teams-app/${name} tem ${width}×${height}; o Teams exige ${size}×${size}.`);
  }
  return buffer;
}

/** Zip mínimo (deflate), suficiente para o Teams. Evita depender de 7z/Compress-Archive. */
function createZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const fileName = Buffer.from(name, 'utf8');
    const compressed = zlib.deflateRawSync(data);
    const crc = zlib.crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // assinatura do cabeçalho local
    local.writeUInt16LE(20, 4); // versão necessária
    local.writeUInt16LE(0x0800, 6); // nomes em UTF-8
    local.writeUInt16LE(8, 8); // método: deflate
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    locals.push(local, fileName, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); // assinatura do diretório central
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(fileName.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, fileName);

    offset += local.length + fileName.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); // fim do diretório central
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, centralDirectory, end]);
}

function main() {
  loadEnv();

  const botId = (process.env.BOT_ID || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(botId)) {
    fail('BOT_ID ausente ou inválido no .env (deve ser o App ID do Azure Bot, um GUID).');
  }

  const developerName = (process.env.TEAMS_APP_DEVELOPER_NAME || '').trim();
  if (!developerName) {
    fail('Defina TEAMS_APP_DEVELOPER_NAME (nome da empresa que aparece no Teams) no .env.');
  }

  const domain = readDomain();

  const template = fs.readFileSync(path.join(appDir, 'manifest.json'), 'utf8');
  const manifestText = template
    .replaceAll('{{BOT_ID}}', botId)
    .replaceAll('{{DOMINIO_PUBLICO}}', domain)
    .replaceAll('{{NOME_DA_EMPRESA}}', developerName);

  const leftover = /\{\{[A-Z_]+\}\}/.exec(manifestText);
  if (leftover) fail(`Placeholder sem valor no manifest: ${leftover[0]}`);

  const manifest = JSON.parse(manifestText); // garante que o JSON final é válido

  const zip = createZip([
    { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') },
    { name: 'color.png', data: readIcon('color.png', 192) },
    { name: 'outline.png', data: readIcon('outline.png', 32) },
  ]);

  fs.mkdirSync(buildDir, { recursive: true });
  const label = (process.argv[3] || domain).replace(/[^a-z0-9.-]/gi, '-');
  const output = path.join(buildDir, `celebre-${label}.zip`);
  fs.writeFileSync(output, zip);

  process.stdout.write(
    [
      '',
      `Pacote gerado: ${path.relative(projectRoot, output)}`,
      `  versão:  ${manifest.version}`,
      `  bot:     ${botId}`,
      `  domínio: ${domain}`,
      '',
      'Confira no Azure Bot → Configuração → Messaging endpoint:',
      `  https://${domain}/api/messages`,
      '',
    ].join('\n'),
  );
}

main();
