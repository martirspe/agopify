import { lookup } from 'node:dns';
import type { IncomingMessage } from 'node:http';
import { get } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

const nonPublic = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) {
  nonPublic.addSubnet(address, prefix, 'ipv4');
}
for (const [address, prefix] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
] as const) {
  nonPublic.addSubnet(address, prefix, 'ipv6');
}
const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');

// The socket uses these exact addresses. A separate DNS precheck followed by a
// default lookup could connect to a different address.
const lookupPublic: LookupFunction = (host, options, callback) => {
  lookup(host, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '');
    const publicAddresses = addresses.filter(({ address, family }) =>
      family === 4
        ? !nonPublic.check(address, 'ipv4')
        : globalIpv6.check(address, 'ipv6') && !nonPublic.check(address, 'ipv6'),
    );
    if (!publicAddresses.length) return callback(new Error('No public address for product image'), '');
    const [first] = publicAddresses;
    if (options.all) return callback(null, publicAddresses);
    callback(null, first.address, first.family);
  });
};

function requestPhoto(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    get(url, {
      agent: false,
      lookup: lookupPublic,
      signal,
      headers: { Accept: 'image/avif,image/webp,image/jpeg,image/png' },
    }, resolve).once('error', reject);
  });
}

/** Reads public catalog photos with a shared timeout and byte limit across redirects. */
export async function downloadProductImage(source: string, maxBytes: number): Promise<Buffer | null> {
  const signal = AbortSignal.timeout(10_000);
  let url = new URL(source);
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    // IP literals bypass Node's lookup callback.
    if (url.protocol !== 'https:' || url.username || url.password || url.port || isIP(host)) return null;
    const response = await requestPhoto(url, signal);
    try {
      if ([301, 302, 303, 307, 308].includes(response.statusCode ?? 0) && response.headers.location) {
        url = new URL(response.headers.location, url);
        continue;
      }
      if (response.statusCode !== 200 || Number(response.headers['content-length']) > maxBytes) return null;
      const chunks: Buffer[] = [];
      let length = 0;
      for await (const chunk of response as AsyncIterable<Buffer>) {
        length += chunk.length;
        if (length > maxBytes) return null;
        chunks.push(chunk);
      }
      return Buffer.concat(chunks, length);
    } finally {
      response.destroy();
    }
  }
  return null;
}
