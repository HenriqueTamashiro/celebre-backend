const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, spawn } = require('child_process');

const projectRoot = path.resolve(__dirname, '..');
const port = Number(process.env.BOT_DEVTUNNEL_PORT || 3000);
const endpointPath = process.env.BOT_DEVTUNNEL_ENDPOINT_PATH || '/api/messages';
const tunnelIdFile =
  process.env.BOT_DEVTUNNEL_ID_FILE || path.join(projectRoot, '.devtunnel', 'bot-tunnel-id.txt');

function print(message = '') {
  process.stdout.write(`${message}\n`);
}

function printError(message = '') {
  process.stderr.write(`${message}\n`);
}

function isWindows() {
  return process.platform === 'win32';
}

function commandExists(command) {
  const check = spawnSync(command, ['--version'], {
    stdio: 'ignore',
    shell: false,
  });

  return check.status === 0;
}

function getWindowsWingetPath() {
  if (!process.env.LOCALAPPDATA) {
    return null;
  }

  return path.join(
    process.env.LOCALAPPDATA,
    'Microsoft',
    'WinGet',
    'Packages',
    'Microsoft.devtunnel_Microsoft.Winget.Source_8wekyb3d8bbwe',
    'devtunnel.exe',
  );
}

function resolveDevtunnelPath() {
  const candidates = [
    path.join(projectRoot, 'tools', isWindows() ? 'devtunnel.exe' : 'devtunnel'),
    path.join(projectRoot, 'tools', 'devtunnel.exe'),
    path.join(projectRoot, 'tools', 'devtunnel'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  if (commandExists('devtunnel')) {
    return 'devtunnel';
  }

  if (isWindows()) {
    const wingetPath = getWindowsWingetPath();
    if (wingetPath && fs.existsSync(wingetPath)) {
      return wingetPath;
    }
  }

  return null;
}

function printInstallHelp() {
  print();
  printError('devtunnel CLI nao foi encontrado no PATH.');
  print();
  print('Instale o Dev Tunnels CLI e rode este comando novamente.');
  print();
  print('Windows (winget):');
  print('  winget install Microsoft.devtunnel');
  print();
  print('Linux/macOS:');
  print('  Baixe o binario oficial em https://aka.ms/TunnelsCliDownload');
  print('  e deixe `devtunnel` disponivel no PATH ou em `tools/devtunnel`.');
  print();
  print('Depois faca login, se necessario:');
  print('  devtunnel user login');
  print();
}

function runDevtunnel(devtunnel, args, options = {}) {
  const result = spawnSync(devtunnel, args, {
    encoding: 'utf8',
    shell: false,
    ...options,
  });

  return {
    status: result.status ?? 1,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
  };
}

function runJsonCommand(devtunnel, args) {
  const result = runDevtunnel(devtunnel, args);
  const combinedOutput = `${result.stdout}${result.stderr}`.trim();

  if (result.status !== 0 || !combinedOutput) {
    return { ok: false, output: combinedOutput };
  }

  try {
    return { ok: true, data: JSON.parse(combinedOutput) };
  } catch {
    return { ok: false, output: combinedOutput };
  }
}

function getPersistedTunnelId() {
  const explicitTunnelId = (process.env.BOT_DEVTUNNEL_ID || '').trim();
  if (explicitTunnelId) {
    return explicitTunnelId;
  }

  if (!fs.existsSync(tunnelIdFile)) {
    return '';
  }

  return fs.readFileSync(tunnelIdFile, 'utf8').trim();
}

function persistTunnelId(tunnelId) {
  fs.mkdirSync(path.dirname(tunnelIdFile), { recursive: true });
  fs.writeFileSync(tunnelIdFile, `${tunnelId}\n`, 'utf8');
}

function ensureLoggedIn(devtunnel) {
  const userStatus = runDevtunnel(devtunnel, ['user', 'show']);
  const output = `${userStatus.stdout}${userStatus.stderr}`;

  if (userStatus.status === 0 && !/Not logged in/i.test(output)) {
    return;
  }

  printError('Voce ainda nao esta logado no devtunnel.');
  print();
  print('Rode:');
  print(`  ${devtunnel} user login`);
  print();
  print('Se o navegador nao abrir ou falhar, use device code:');
  print(`  ${devtunnel} user login --use-device-code-auth`);
  print();
  process.exit(1);
}

function extractTunnelId(payload) {
  if (!payload || typeof payload !== 'object') {
    return '';
  }

  if (typeof payload.tunnelId === 'string' && payload.tunnelId.trim()) {
    return payload.tunnelId.trim();
  }

  // O CLI atual devolve { "tunnel": { "tunnelId": "..." } }.
  if (payload.tunnel && typeof payload.tunnel === 'object') {
    return extractTunnelId(payload.tunnel);
  }

  return '';
}

function createTunnel(devtunnel) {
  const createdTunnel = runJsonCommand(devtunnel, ['create', '-a', '-j']);

  if (!createdTunnel.ok) {
    printError('Nao foi possivel criar um novo tunnel persistente.');
    if (createdTunnel.output) {
      printError(createdTunnel.output);
    }
    process.exit(1);
  }

  const tunnelId = extractTunnelId(createdTunnel.data);
  if (!tunnelId) {
    printError('Nao foi possivel identificar o tunnel ID criado pelo devtunnel.');
    process.exit(1);
  }

  persistTunnelId(tunnelId);

  print(`Tunnel ID persistido em: ${tunnelIdFile}`);
  print(`Tunnel ID: ${tunnelId}`);
  print();

  return tunnelId;
}

function resolveTunnelId(devtunnel) {
  const tunnelId = getPersistedTunnelId();

  if (tunnelId) {
    print(`Reutilizando tunnel ID persistido: ${tunnelId}`);
    print();
    return tunnelId;
  }

  print('Nenhum tunnel ID persistido foi encontrado.');
  print('Criando um novo tunnel persistente para reaproveitar nas proximas execucoes...');
  print();
  return createTunnel(devtunnel);
}

function hasConfiguredPort(devtunnel, tunnelId) {
  const ports = runJsonCommand(devtunnel, ['port', 'list', tunnelId, '-j']);

  if (!ports.ok) {
    return false;
  }

  const payload = ports.data;
  if (Array.isArray(payload)) {
    return payload.some((entry) => Number(entry.portNumber) === port);
  }

  if (Array.isArray(payload.ports)) {
    return payload.ports.some((entry) => Number(entry.portNumber) === port);
  }

  return Number(payload.portNumber) === port;
}

function ensurePort(devtunnel, tunnelId) {
  if (hasConfiguredPort(devtunnel, tunnelId)) {
    return;
  }

  print(`Configurando a porta ${port} no tunnel persistente...`);
  print();

  const result = runDevtunnel(devtunnel, [
    'port',
    'create',
    tunnelId,
    '-p',
    String(port),
    '--protocol',
    'http',
  ]);

  const output = `${result.stdout}${result.stderr}`;
  const portAlreadyExists = /already exists|conflicts with an existing port/i.test(output);

  if (result.status !== 0 && !portAlreadyExists) {
    printError(`Falha ao configurar a porta ${port} no tunnel ${tunnelId}.`);
    if (output.trim()) {
      printError(output.trim());
    }
    process.exit(1);
  }
}

function hostTunnel(devtunnel, tunnelId) {
  print(`Hospedando tunnel persistente: ${tunnelId}`);
  print();

  const child = spawn(devtunnel, ['host', tunnelId], {
    stdio: 'inherit',
    shell: false,
  });

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

function main() {
  const devtunnel = resolveDevtunnelPath();

  if (!devtunnel) {
    printInstallHelp();
    process.exit(1);
  }

  print();
  print('Iniciando dev tunnel para o bot...');
  print();
  print(`CLI: ${devtunnel}`);
  print(`Porta local: ${port}`);
  print();

  ensureLoggedIn(devtunnel);

  const tunnelId = resolveTunnelId(devtunnel);
  // A URL pública leva a PORTA: "sneaky-chair-2lpw6pb.brs" → https://sneaky-chair-2lpw6pb-3000.brs.devtunnels.ms
  // Sem o "-3000", o túnel responde 404 e o Teams nunca chega ao Celebre.
  const [name, ...region] = tunnelId.split('.');
  print('Messaging endpoint do bot no Azure (Bot → Configuração), exatamente assim:');
  print(`  https://${name}-${port}.${region.join('.')}.devtunnels.ms${endpointPath}`);
  print();
  ensurePort(devtunnel, tunnelId);
  hostTunnel(devtunnel, tunnelId);
}

main();
