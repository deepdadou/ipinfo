#!/usr/bin/env node

'use strict';

const os = require('os');
const dns = require('dns');
const { exec } = require('child_process');
const https = require('https');
const http = require('http');

// ─── Colors ──────────────────────────────────────────────────────────────────
const CLR = {
  reset:   '\x1b[0m',
  bold:    '\x1b[1m',
  dim:     '\x1b[2m',
  red:     '\x1b[31m',
  green:   '\x1b[32m',
  yellow:  '\x1b[33m',
  blue:    '\x1b[34m',
  magenta: '\x1b[35m',
  cyan:    '\x1b[36m',
  white:   '\x1b[37m',
};

const c = {
  l: s  => `${CLR.cyan}${s}${CLR.reset}`,
  v: s  => `${CLR.white}${s}${CLR.reset}`,
  ok: s => `${CLR.green}${s}${CLR.reset}`,
  warn:s=> `${CLR.yellow}${s}${CLR.reset}`,
  err: s=> `${CLR.red}${s}${CLR.reset}`,
  title:s=>`${CLR.bold}${CLR.magenta}${s}${CLR.reset}`,
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getLocalIPs() {
  const ifs = os.networkInterfaces();
  const out = [];
  for (const [name, list] of Object.entries(ifs)) {
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        out.push({ iface: name, addr: info.address });
      }
    }
  }
  return out;
}

function fetch(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    const req = mod.get(url, { headers: { 'User-Agent': 'ipinfo-cli/1.0.0' } }, res => {
      if (res.statusCode !== 200) { reject(new Error('HTTP ' + res.statusCode)); return; }
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs || 8000, () => { req.destroy(); reject(new Error('timeout')); });
  });
}

async function getPublicIPData() {
  try {
    const raw = await fetch('http://ip-api.com/json/?fields=status,message,country,countryCode,region,regionName,city,zip,lat,lon,timezone,isp,org,as,query', 5000);
    const json = JSON.parse(raw);
    if (json.status === 'fail') throw new Error(json.message || 'ip-api.com fail');
    return { ip: json.query, data: json };
  } catch (_) {
    const raw2 = await fetch('https://ipinfo.io/json', 5000);
    const j2 = JSON.parse(raw2);
    return { ip: j2.ip, data: j2 };
  }
}

// ─── Commands ────────────────────────────────────────────────────────────────
async function cmdPublic() {
  console.log('\n  ' + c.title('━━━ Public IP ━━━'));
  const { ip } = await getPublicIPData();
  console.log('\n  ' + c.l('Public IP') + ': ' + c.v(ip) + '\n');
}

async function cmdGeo() {
  console.log('\n  ' + c.title('━━━ Geolocation ━━━'));
  const { ip, data } = await getPublicIPData();
  const g = data;
  const rows = [
    ['IP',       g.query || ip],
    ['Country',  g.country + (g.countryCode ? ' (' + g.countryCode + ')' : '')],
    ['Region',   g.regionName || g.region],
    ['City',     g.city || '-'],
    ['ZIP',      g.zip || '-'],
    ['Timezone', g.timezone || '-'],
    ['ISP',      g.isp || '-'],
    ['Org',      g.org || '-'],
  ];
  for (const [k, v] of rows) {
    if (v && v !== '-' && v !== undefined) {
      console.log('  ' + c.l(k.padEnd(10)) + ' ' + c.v(v));
    }
  }
  console.log();
}

function cmdDNS(domain) {
  if (!domain) {
    console.error('\n  ' + c.err('Usage:') + ' ipinfo dns <domain>\n');
    process.exit(1);
  }
  console.log('\n  ' + c.title('━━━ DNS Lookup ━━━'));
  console.log('  ' + c.l('Domain') + ': ' + c.v(domain) + '\n');

  const types = ['A', 'AAAA', 'MX', 'NS', 'TXT'];
  let done = 0;
  for (const type of types) {
    dns.resolve(domain, type, (err, results) => {
      done++;
      if (!err && results && results.length) {
        console.log('  ' + c.l(type.padEnd(5)) + ' ' + c.v(Array.isArray(results[0]) ? JSON.stringify(results[0]) : String(results[0])));
      }
      if (done === types.length) console.log();
    });
  }
}

function cmdPing(domain) {
  const host = domain || 'google.com';
  console.log('\n  ' + c.title('━━━ Ping ━━━'));
  console.log('  ' + c.l('Host') + ': ' + c.v(host) + '\n');
  const count = process.platform === 'win32' ? '-n 4' : '-c 4';
  exec(`ping ${count} ${host}`, { timeout: 15000 }, (err, stdout, stderr) => {
    const out = stdout || stderr;
    if (out) {
      out.split('\n').forEach(line => {
        if (line.trim()) console.log('  ' + c.v(line.trim()));
      });
    }
    if (err && !out) {
      console.error('  ' + c.err('Failed:') + ' ' + err.message + '\n');
      process.exit(1);
    }
    console.log();
  });
}

function cmdTrace(domain) {
  const host = domain || 'google.com';
  console.log('\n  ' + c.title('━━━ Traceroute ━━━'));
  console.log('  ' + c.l('Host') + ': ' + c.v(host) + '\n');
  const cmd = process.platform === 'win32' ? 'tracert ' + host : 'traceroute ' + host;
  exec(cmd, { timeout: 30000 }, (err, stdout, stderr) => {
    const out = stdout || stderr;
    if (out) {
      out.split('\n').forEach(line => {
        if (line.trim()) console.log('  ' + c.v(line.trim()));
      });
    }
    if (err && !out) {
      console.error('  ' + c.err('Failed:') + ' ' + err.message + '\n');
      process.exit(1);
    }
    console.log();
  });
}

function cmdInfo() {
  const hostname = os.hostname();
  const platform = os.type() + ' ' + os.release() + ' / ' + os.arch();
  const cpus = os.cpus();
  const cpuModel = (cpus[0] && cpus[0].model) ? cpus[0].model.trim() : 'unknown';
  const cpuCores = cpus.length;
  const uptime = Math.floor(os.uptime());
  const days = Math.floor(uptime / 86400);
  const memFree = (os.freemem() / (1024 * 1024 * 1024)).toFixed(2);
  const memTotal = (os.totalmem() / (1024 * 1024 * 1024)).toFixed(2);
  const loadAvg = os.loadavg().map(n => n.toFixed(2)).join(', ');

  console.log('\n  ' + c.title('╔════════════════════════════════════╗'));
  console.log('  ' + c.title('║         IPINFO  v1.0.0          ║'));
  console.log('  ' + c.title('╚════════════════════════════════════╝') + '\n');

  console.log('  ' + c.l('Hostname') + ': ' + c.v(hostname));
  console.log('  ' + c.l('OS') + ':       ' + c.v(platform));
  console.log('  ' + c.l('CPU') + ':      ' + c.v(cpuModel + ' x' + cpuCores));
  console.log('  ' + c.l('Uptime') + ':   ' + c.v(uptime + 's (' + days + 'd)'));
  console.log('  ' + c.l('Memory') + ':   ' + c.v(memFree + ' GB / ' + memTotal + ' GB free'));
  console.log('  ' + c.l('Load') + ':     ' + c.v(loadAvg));

  const localIPs = getLocalIPs();
  if (localIPs.length) {
    console.log('\n  ' + c.title('─── Local IP Addresses ───'));
    for (const { iface, addr } of localIPs) {
      console.log('  ' + c.l(iface.padEnd(10)) + ' ' + c.v(addr));
    }
  } else {
    console.log('\n  ' + c.warn('No external local IPs found (only loopback?)'));
  }
  console.log();
}

// ─── CLI Router ───────────────────────────────────────────────────────────────
const [cmd, arg] = process.argv.slice(2);

const commands = {
  public: cmdPublic,
  geo:    cmdGeo,
  dns:    () => cmdDNS(arg),
  ping:   () => cmdPing(arg),
  trace:  () => cmdTrace(arg),
};

if (!cmd) {
  cmdInfo();
} else if (commands[cmd]) {
  commands[cmd]();
} else {
  console.error('\n  ' + c.err('Unknown command:') + ' ' + cmd);
  console.error('  ' + c.warn('Usage:') + ' ipinfo [public|geo|dns|ping|trace] [args]\n');
  process.exit(1);
}