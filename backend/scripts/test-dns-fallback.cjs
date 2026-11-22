const dns = require('node:dns');

const retryableCodes = new Set(['ECONNREFUSED', 'ETIMEOUT', 'ENOTFOUND', 'ESERVFAIL']);
const srvHint = 'Hãy tắt WARP/VPN hoặc đổi DNS (TEST_DNS_SERVERS).';

class SrvResolutionError extends Error {
  constructor(detail) {
    super(`Không phân giải được DNS SRV của Atlas. ${detail} ${srvHint}`);
  }
}

function dnsCode(error) {
  const code = error?.code;
  return typeof code === 'string' && Object.values(dns).includes(code) ? code : 'không rõ mã lỗi';
}

async function ensureSrvResolvable(host) {
  // Bound the probes so an unresponsive resolver leaves time to retry during preflight.
  const resolver = new dns.promises.Resolver({ timeout: 1500, tries: 1 });
  resolver.setServers(dns.getServers());
  const service = '_mongodb._tcp.' + host;
  try {
    await resolver.resolveSrv(service);
    return;
  } catch (localError) {
    const localFailure = `DNS hiện tại: ${dnsCode(localError)}.`;
    if (!retryableCodes.has(localError.code)) throw new SrvResolutionError(localFailure);

    const override = process.env.TEST_DNS_SERVERS?.trim();
    const servers = override ? override.split(',').map(server => server.trim()) : ['1.1.1.1', '8.8.8.8'];
    try {
      resolver.setServers(servers);
      dns.setServers(servers);
    } catch {
      throw new SrvResolutionError(`${localFailure} Không áp dụng được TEST_DNS_SERVERS.`);
    }
    try {
      await resolver.resolveSrv(service);
    } catch (fallbackError) {
      throw new SrvResolutionError(`${localFailure} DNS dự phòng: ${dnsCode(fallbackError)}.`);
    }
    console.log('DNS cục bộ chặn truy vấn SRV; dùng DNS công cộng cho kết nối Atlas');
  }
}

module.exports = { ensureSrvResolvable, SrvResolutionError };
