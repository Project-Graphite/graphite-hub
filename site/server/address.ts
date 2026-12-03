import type { IncomingMessage } from 'node:http';
import { BlockList, isIPv6 } from 'node:net';

let cloudflare = cloudflareRanges(`
  173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18
  108.162.192.0/18 190.93.240.0/20 188.114.96.0/20 197.234.240.0/22 198.41.128.0/17
  162.158.0.0/15 104.16.0.0/13 104.24.0.0/14 172.64.0.0/13 131.0.72.0/22
  2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32 2405:8100::/32
  2a06:98c0::/29 2c0f:f248::/32
`);

export function cloudflareRanges(text: string) {
  const ranges = new BlockList();
  for (const line of text.split(/\s+/).filter(Boolean)) {
    const [address, prefix] = line.split('/');
    ranges.addSubnet(address, Number(prefix), isIPv6(address) ? 'ipv6' : 'ipv4');
  }
  return ranges;
}

export async function refreshCloudflareRanges() {
  const lists = await Promise.all(
    ['https://www.cloudflare.com/ips-v4', 'https://www.cloudflare.com/ips-v6'].map(async (url) => {
      const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) {
        throw new Error(`Cloudflare answered ${response.status} for ${url}`);
      }
      return response.text();
    }),
  );
  cloudflare = cloudflareRanges(lists.join('\n'));
}

function plain(address: string) {
  return address.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, '');
}

export function inRanges(ranges: BlockList, address: string) {
  const bare = plain(address);
  return ranges.check(bare, isIPv6(bare) ? 'ipv6' : 'ipv4');
}

export function viaEdge(request: IncomingMessage) {
  return request.headers['x-forwarded-for'] !== undefined;
}

function peerOf(request: IncomingMessage) {
  const forwarded = (request.headers['x-forwarded-for'] as string | undefined)
    ?.split(',')
    .map((part) => part.trim());
  return { forwarded, peer: plain(forwarded?.at(-1) ?? request.socket.remoteAddress ?? '') };
}

export function fromCloudflare(request: IncomingMessage, ranges = cloudflare) {
  const { forwarded, peer } = peerOf(request);
  return forwarded !== undefined && inRanges(ranges, peer);
}

export function clientAddress(request: IncomingMessage, ranges = cloudflare) {
  const { peer } = peerOf(request);
  const original = request.headers['cf-connecting-ip'] as string | undefined;
  return original && fromCloudflare(request, ranges) ? plain(original) : peer;
}

export function countryOf(request: IncomingMessage, trusted = fromCloudflare(request)) {
  const code = String(request.headers['cf-ipcountry'] ?? '').toUpperCase();
  return trusted && /^[A-Z]{2}$/.test(code) && !['XX', 'T1'].includes(code) ? code : undefined;
}
