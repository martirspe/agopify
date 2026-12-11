import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import dns from 'node:dns';
import { EventEmitter } from 'node:events';
import https from 'node:https';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { DeleteObjectsCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { BadRequestException, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';

it('converts a configured inline payment image without fetching remote media', async () => {
  const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#ffffff' } }).png().toBuffer();
  const url = `data:image/png;base64,${png.toString('base64')}`;
  const media = new MediaService(new ConfigService());
  const jpeg = await media.jpegForMessaging('tenant-a', url, true);
  expect(await sharp(jpeg!).metadata()).toMatchObject({ format: 'jpeg', width: 64, height: 64 });
  expect(media.messagingImageCacheKey(url, true)).toMatch(/^payment-qr:[0-9a-f]{64}$/);
  await expect(media.jpegForMessaging('tenant-a', 'https://example.test/qr.png', true)).resolves.toBeNull();
});
import { MEDIA_CACHE_CONTROL, MEDIA_MAX_EDGE_PX, MediaService } from './media.service';

const CDN = 'https://cdn.example.pe';
const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#c8f542' } });
const asUpload = (contentType: 'image/jpeg' | 'image/png' | 'image/webp', bytes: Buffer) => ({
  contentType,
  data: bytes.toString('base64'),
});

describe('MediaService', () => {
  let png: Buffer;
  beforeAll(async () => {
    png = await solid(2400, 1200).png().toBuffer();
  });
  afterEach(() => jest.restoreAllMocks());

  describe('s3 storage', () => {
    const service = () =>
      new MediaService(
        new ConfigService({
          MEDIA_STORAGE: 's3',
          AWS_REGION: 'us-east-1',
          MEDIA_S3_BUCKET: 'agopify-media',
          MEDIA_CDN_URL: `${CDN}/`,
        }),
      );

    it('stores a resized WebP as a private, immutable object under the tenant prefix', async () => {
      const send = jest.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never);
      const { url } = await service().upload('tenant-a', asUpload('image/png', png));

      expect(url).toMatch(/^https:\/\/cdn\.example\.pe\/media\/tenant-a\/[a-f0-9]{32}\.webp$/);
      const command = send.mock.calls[0][0] as PutObjectCommand;
      expect(command).toBeInstanceOf(PutObjectCommand);
      expect(command.input).toMatchObject({
        Bucket: 'agopify-media',
        Key: url.replace(`${CDN}/`, ''),
        ContentType: 'image/webp',
        CacheControl: MEDIA_CACHE_CONTROL,
        IfNoneMatch: '*',
      });
      expect(command.input).not.toHaveProperty('ACL');
      const stored = await sharp(command.input.Body as Buffer).metadata();
      expect(stored).toMatchObject({ format: 'webp', width: MEDIA_MAX_EDGE_PX, height: MEDIA_MAX_EDGE_PX / 2 });
    });

    it('applies the EXIF orientation and strips metadata', async () => {
      const send = jest.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never);
      const rotated = await solid(400, 200).jpeg().withMetadata({ orientation: 6 }).toBuffer();
      await service().upload('tenant-a', asUpload('image/jpeg', rotated));

      const stored = await sharp((send.mock.calls[0][0] as PutObjectCommand).input.Body as Buffer).metadata();
      expect(stored).toMatchObject({ width: 200, height: 400 });
      expect(stored.orientation).toBeUndefined();
      expect(stored.exif).toBeUndefined();
    });

    it('rejects undecodable files and mismatched types before calling S3', async () => {
      const send = jest.spyOn(S3Client.prototype, 'send');
      const corrupt = Buffer.concat([png.subarray(0, 16), Buffer.alloc(64)]);
      await expect(service().upload('tenant-a', asUpload('image/png', corrupt))).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service().upload('tenant-a', asUpload('image/jpeg', png))).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(send).not.toHaveBeenCalled();
    });

    it('hides provider errors behind a retryable message', async () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      jest.spyOn(S3Client.prototype, 'send').mockRejectedValue(new Error('AccessDenied') as never);
      await expect(service().upload('tenant-a', asUpload('image/png', png))).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('deletes only objects under the tenant prefix', async () => {
      const send = jest.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never);
      const own = `${CDN}/media/tenant-a/${'a'.repeat(32)}.webp`;
      await service().remove('tenant-a', [
        own,
        own,
        `${CDN}/media/tenant-b/${'b'.repeat(32)}.webp`,
        `${CDN}/media/tenant-a/../tenant-b/${'c'.repeat(32)}.webp`,
        `https://app.example.pe/api/v1/media/${'d'.repeat(32)}.webp`,
        'https://other.example.com/photo.webp',
      ]);

      expect(send).toHaveBeenCalledTimes(1);
      const command = send.mock.calls[0][0] as DeleteObjectsCommand;
      expect(command).toBeInstanceOf(DeleteObjectsCommand);
      expect(command.input.Delete?.Objects).toEqual([{ Key: `media/tenant-a/${'a'.repeat(32)}.webp` }]);
    });

    it('never fails the caller when a delete fails', async () => {
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      jest.spyOn(S3Client.prototype, 'send').mockRejectedValue(new Error('AccessDenied') as never);
      await expect(
        service().remove('tenant-a', [`${CDN}/media/tenant-a/${'a'.repeat(32)}.webp`]),
      ).resolves.toBeUndefined();
    });
  });

  describe('local storage', () => {
    let dir: string;
    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), 'media-'));
    });
    afterEach(() => rm(dir, { recursive: true, force: true }));

    it('stores a WebP file, serves it back and never deletes local files', async () => {
      const send = jest.spyOn(S3Client.prototype, 'send');
      const media = new MediaService(
        new ConfigService({ UPLOADS_DIR: dir, PUBLIC_API_BASE_URL: 'https://app.example.pe/api/v1' }),
      );
      const { url } = await media.upload('tenant-a', asUpload('image/png', png));
      expect(url).toMatch(/^https:\/\/app\.example\.pe\/api\/v1\/media\/[a-f0-9]{32}\.webp$/);

      const file = url.split('/').pop()!;
      const served = await media.read(file);
      expect(served.contentType).toBe('image/webp');
      await expect(media.read('../secret.png')).rejects.toThrow();

      await media.remove('tenant-a', [url]);
      await expect(media.read(file)).resolves.toBeDefined();
      expect(send).not.toHaveBeenCalled();
    });

    it('converts its own photos to JPEG for WhatsApp without using the network', async () => {
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const get = jest.spyOn(https, 'get');
      const media = new MediaService(
        new ConfigService({ UPLOADS_DIR: dir, PUBLIC_API_BASE_URL: 'https://app.example.pe/api/v1' }),
      );
      const { url } = await media.upload('tenant-a', asUpload('image/png', png));

      const jpeg = await media.jpegForMessaging('tenant-a', url);
      expect(await sharp(jpeg!).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 600 });
      await expect(
        media.jpegForMessaging('tenant-a', 'https://[::1]/photo.png'),
      ).resolves.toBeNull();
      expect(get).not.toHaveBeenCalled();
    });

    it('exports bytes even when the stored URL uses a different host or port', async () => {
      const media = new MediaService(
        new ConfigService({ UPLOADS_DIR: dir, PUBLIC_API_BASE_URL: 'http://localhost:3100/api/v1' }),
      );
      const { url } = await media.upload('tenant-a', asUpload('image/png', png));
      const file = url.split('/').pop()!;
      const staleHostUrl = `http://localhost:3000/api/v1/media/${file}`;

      // Commit gate stays host-strict; export reads by path shape.
      expect(media.isOwnUpload('tenant-a', staleHostUrl)).toBe(false);
      const bytes = await media.bytesForExport('tenant-a', staleHostUrl);
      expect(bytes?.length).toBeGreaterThan(0);
      await expect(
        media.bytesForExport('tenant-a', 'http://169.254.169.254/latest/meta-data'),
      ).resolves.toBeNull();
    });
  });

  describe('external photos for WhatsApp', () => {
    function mockNetwork(addresses: Record<string, dns.LookupAddress[]>, responses: IncomingMessage[]) {
      jest.spyOn(dns, 'lookup').mockImplementation((host, _options, callback) => {
        (callback as (error: null, result: dns.LookupAddress[]) => void)(null, addresses[host] ?? []);
      });
      return jest.spyOn(https, 'get').mockImplementation((url, options, callback) => {
        const request = new EventEmitter() as ClientRequest;
        const host = (url as URL).hostname;
        queueMicrotask(() => {
          (options as https.RequestOptions).lookup!(host, { all: true }, (error, addresses) => {
            if (error) {
              request.emit('error', error);
              return;
            }
            expect(addresses).toEqual([{ address: '93.184.216.34', family: 4 }]);
            callback!(responses.shift()!);
          });
        });
        return request;
      });
    }

    function response(statusCode: number, headers: IncomingMessage['headers'], chunks: Buffer[] = []) {
      return Object.assign(Readable.from(chunks), { statusCode, headers }) as IncomingMessage;
    }

    const shop = 'https://shop.example.pe/wp-content/uploads/photo.webp';
    const shopAddress = [{ address: '93.184.216.34', family: 4 }];

    it('stores an imported AVIF as optimized WebP in the tenant S3 prefix', async () => {
      const avif = await solid(2400, 1200).avif().toBuffer();
      mockNetwork({ 'shop.example.pe': shopAddress }, [response(200, {}, [avif])]);
      const send = jest.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never);
      const media = new MediaService(new ConfigService({
        MEDIA_STORAGE: 's3',
        AWS_REGION: 'us-east-1',
        MEDIA_S3_BUCKET: 'agopify-media',
        MEDIA_CDN_URL: CDN,
      }));

      const url = await media.storeImportedPhoto('tenant-a', shop);
      const command = send.mock.calls[0][0] as PutObjectCommand;
      expect(url).toMatch(/^https:\/\/cdn\.example\.pe\/media\/tenant-a\/[a-f0-9]{32}\.webp$/);
      expect(command.input).toMatchObject({
        Key: url.slice(CDN.length + 1),
        ContentType: 'image/webp',
        CacheControl: MEDIA_CACHE_CONTROL,
      });
      expect(await sharp(command.input.Body as Buffer).metadata()).toMatchObject({
        format: 'webp', width: 1600, height: 800,
      });
    });

    it('reduces the weight of a large import without reducing its dimensions', async () => {
      const raw = { width: 1200, height: 1200, channels: 3 as const };
      const pixels = randomBytes(raw.width * raw.height * raw.channels);
      const source = await sharp(pixels, { raw }).png().toBuffer();
      const standard = await sharp(source).webp({ quality: 82, smartSubsample: true }).toBuffer();
      expect(standard.length).toBeGreaterThan(400_000);
      mockNetwork({ 'shop.example.pe': shopAddress }, [response(200, {}, [source])]);
      const send = jest.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never);
      const media = new MediaService(new ConfigService({
        MEDIA_STORAGE: 's3',
        AWS_REGION: 'us-east-1',
        MEDIA_S3_BUCKET: 'agopify-media',
        MEDIA_CDN_URL: CDN,
      }));

      await media.storeImportedPhoto('tenant-a', shop);
      const command = send.mock.calls[0][0] as PutObjectCommand;
      const optimized = command.input.Body as Buffer;
      expect(optimized.length).toBeLessThan(standard.length);
      expect(await sharp(optimized).metadata()).toMatchObject({
        format: 'webp', width: raw.width, height: raw.height,
      });
    });

    it('converts a WooCommerce WebP after following a redirect to a public CDN', async () => {
      const webp = await solid(2400, 1200).webp().toBuffer();
      const get = mockNetwork({
        'shop.example.pe': shopAddress,
        'images.example.pe': [...shopAddress, { address: '::ffff:127.0.0.1', family: 6 }],
      }, [
        response(302, { location: 'https://images.example.pe/photo.webp' }),
        response(200, {}, [webp]),
      ]);

      const jpeg = await new MediaService(new ConfigService()).jpegForMessaging('tenant-a', shop);
      expect(jpeg).not.toBeNull();
      expect(await sharp(jpeg!).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 600 });
      expect(get).toHaveBeenCalledTimes(2);
    });

    it('rejects a redirect whose hostname resolves only to a private address', async () => {
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      mockNetwork({
        'shop.example.pe': shopAddress,
        'images.example.pe': [{ address: '10.0.0.1', family: 4 }],
      }, [response(302, { location: 'https://images.example.pe/photo.webp' })]);
      await expect(new MediaService(new ConfigService()).jpegForMessaging('tenant-a', shop)).resolves.toBeNull();
    });

    it('stops reading a photo that exceeds the byte limit without a content length', async () => {
      const large = response(200, {}, [Buffer.alloc(3_000_000), Buffer.alloc(3_000_000)]);
      mockNetwork({ 'shop.example.pe': shopAddress }, [large]);
      await expect(new MediaService(new ConfigService()).jpegForMessaging('tenant-a', shop)).resolves.toBeNull();
      expect(large.destroyed).toBe(true);
    });
  });

  describe('s3 export ownership', () => {
    it('reads CDN bytes by tenant path even if MEDIA_CDN_URL host changed', async () => {
      const media = new MediaService(
        new ConfigService({
          MEDIA_STORAGE: 's3',
          AWS_REGION: 'us-east-1',
          MEDIA_S3_BUCKET: 'agopify-media',
          MEDIA_CDN_URL: 'https://cdn-new.example.pe',
        }),
      );
      const file = `${'a'.repeat(32)}.webp`;
      const stale = `https://cdn-old.example.pe/media/tenant-a/${file}`;
      const foreign = `https://cdn-old.example.pe/media/tenant-b/${file}`;
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        arrayBuffer: async () => Uint8Array.of(1, 2, 3).buffer,
      } as unknown as Response);

      expect(media.isOwnUpload('tenant-a', stale)).toBe(false);
      expect(media.isOwnUpload('tenant-a', foreign)).toBe(false);
      await expect(media.bytesForExport('tenant-a', stale)).resolves.toEqual(Buffer.from([1, 2, 3]));
      expect(fetchSpy).toHaveBeenCalledWith(
        `https://cdn-new.example.pe/media/tenant-a/${file}`,
        expect.any(Object),
      );
      await expect(media.bytesForExport('tenant-a', foreign)).resolves.toBeNull();
    });
  });
});
