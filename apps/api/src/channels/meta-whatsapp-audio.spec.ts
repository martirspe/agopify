import { ConfigService } from '@nestjs/config';
import { OpenAiTranscriptionService } from '../ai-models/openai-transcription.service';
import { MetaWhatsAppClient } from './meta-whatsapp.client';

describe('WhatsApp voice media', () => {
  const channel = { phoneNumberId: '456', accessToken: 'meta-fixture' };
  const lookaside = 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?id=123';
  afterEach(() => jest.restoreAllMocks());

  it('downloads authenticated Ogg Opus and sends a multipart file for transcription', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ url: lookaside, mime_type: 'audio/ogg; codecs=opus' }))
      .mockResolvedValueOnce(new Response('ogg fixture'))
      .mockResolvedValueOnce(Response.json({ text: ' ¿Tienes talla 40? ' }));
    const file = await new MetaWhatsAppClient().downloadAudio('123', channel);
    expect(file?.name).toBe('audio.ogg');
    expect(await file?.text()).toBe('ogg fixture');
    expect((fetch.mock.calls[0][0] as URL).searchParams.get('phone_number_id')).toBe('456');
    expect(fetch.mock.calls[1][1]).toMatchObject({
      redirect: 'error',
      headers: { Authorization: 'Bearer meta-fixture' },
    });

    const config = { get: () => 'openai-fixture' } as unknown as ConfigService;
    const transcript = await new OpenAiTranscriptionService(config).transcribe(file!);
    expect(transcript).toBe('¿Tienes talla 40?');
    const [url, request] = fetch.mock.calls[2];
    expect(url).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect(request?.headers).toEqual({ Authorization: 'Bearer openai-fixture' });
    expect((request?.body as FormData).get('model')).toBe('gpt-transcribe');
    expect((request?.body as FormData).get('file')).toMatchObject({ name: 'audio.ogg' });
  });

  it('never forwards the channel token to an unapproved media host', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ url: 'https://example.org/file', mime_type: 'audio/ogg' }));
    await expect(new MetaWhatsAppClient().downloadAudio('123', channel)).rejects.toThrow('Invalid WhatsApp media origin');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('rejects oversized downloads even when the metadata omits their size', async () => {
    jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ url: lookaside, mime_type: 'audio/ogg' }))
      .mockResolvedValueOnce(new Response(new Uint8Array(16 * 1024 * 1024 + 1)));
    await expect(new MetaWhatsAppClient().downloadAudio('123', channel)).resolves.toBeNull();
  });

  it('refreshes the link when the temporary Meta download returns 404', async () => {
    const refreshed = `${lookaside}&refresh=1`;
    const fetch = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ url: lookaside, mime_type: 'audio/ogg' }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ url: refreshed, mime_type: 'audio/ogg' }))
      .mockResolvedValueOnce(new Response('ogg fixture'));
    await expect(new MetaWhatsAppClient().downloadAudio('123', channel)).resolves.toMatchObject({ name: 'audio.ogg' });
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(String(fetch.mock.calls[2][0])).toBe(String(fetch.mock.calls[0][0]));
    expect(String(fetch.mock.calls[3][0])).toBe(refreshed);
  });

  it.each([
    [503, undefined, 2],
    [429, '120', 1],
    [401, undefined, 1],
  ] as const)('limits transcription requests for HTTP %s with Retry-After %s', async (status, retryAfter, calls) => {
    const fetch = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, {
        status,
        headers: retryAfter ? { 'retry-after': retryAfter } : undefined,
      }))
      .mockResolvedValueOnce(Response.json({ text: 'Hola' }));
    const config = { get: () => 'openai-fixture' } as unknown as ConfigService;
    const result = new OpenAiTranscriptionService(config).transcribe(new File(['ogg fixture'], 'audio.ogg'));
    if (calls === 2) await expect(result).resolves.toBe('Hola');
    else await expect(result).rejects.toThrow('Audio transcription failed');
    expect(fetch).toHaveBeenCalledTimes(calls);
  });

  it('stops after the retry budget is exhausted', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch')
      .mockImplementation(async () => new Response(null, { status: 503 }));
    const config = { get: () => 'openai-fixture' } as unknown as ConfigService;
    await expect(new OpenAiTranscriptionService(config).transcribe(new File(['ogg fixture'], 'audio.ogg')))
      .rejects.toThrow('Audio transcription failed');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
