import { MetaWhatsAppClient } from './meta-whatsapp.client';

const token = 'fixture-access-value-long-enough';
const params = { phoneNumberId: '123', accessToken: token, toPhone: '51000000000', templateName: 'follow_up', languageCode: 'es_PE' };
const respond = (payload: unknown, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => payload });

describe('Meta WhatsApp template API', () => {
  const fetchMock = jest.fn();
  const client = new MetaWhatsAppClient();
  beforeEach(() => { jest.spyOn(global, 'fetch').mockImplementation(fetchMock); fetchMock.mockReset(); });
  afterEach(() => jest.restoreAllMocks());

  it('queries the WABA, filters approval and paginates without following external URLs', async () => {
    fetchMock.mockResolvedValueOnce(respond({ data: [{ id: '1', status: 'APPROVED' }, { id: '2', status: 'PAUSED' }], paging: { next: 'https://untrusted.invalid', cursors: { after: 'cursor' } } }))
      .mockResolvedValueOnce(respond({ data: [{ id: '3', status: 'APPROVED' }] }));
    const result = await client.listMessageTemplates({ wabaId: '456', accessToken: token });
    expect(result.templates?.map(item => item.id)).toEqual(['1', '3']);
    const url = fetchMock.mock.calls[1][0] as URL;
    expect(url.host).toBe('graph.facebook.com');
    expect(url.pathname).toContain('/456/message_templates');
    expect(url.searchParams.get('after')).toBe('cursor');
    expect(url.searchParams.has('access_token')).toBe(false);
  });

  it('reads the full WABA catalog with effective categories, review states and quality', async () => {
    const approved = {
      id: '1',
      name: 'order_update',
      language: 'es_PE',
      category: 'UTILITY',
      status: 'APPROVED',
    };
    const pending = {
      id: '2',
      name: 'offer',
      language: 'es_PE',
      category: 'MARKETING',
      status: 'PENDING',
    };
    const rejected = {
      ...pending,
      status: 'REJECTED',
      rejected_reason: 'INCORRECT_CATEGORY',
    };
    const paused = {
      ...approved,
      id: '3',
      status: 'PAUSED',
      quality_score: { score: 'RED' },
    };
    fetchMock
      .mockResolvedValueOnce(
        respond({
          data: [approved, pending],
          paging: {
            next: 'https://untrusted.invalid',
            cursors: { after: 'cursor' },
          },
        }),
      )
      .mockResolvedValueOnce(respond({ data: [rejected, paused] }));

    await expect(
      client.listMessageTemplateCatalog({ wabaId: '456', accessToken: token }),
    ).resolves.toEqual({ ok: true, templates: [approved, rejected, paused] });
    const requests = fetchMock.mock.calls as Array<[URL, RequestInit]>;
    expect(requests).toHaveLength(2);
    for (const [url, options] of requests) {
      expect(url.origin).toBe('https://graph.facebook.com');
      expect(url.pathname).toMatch(/\/456\/message_templates$/);
      expect(url.searchParams.get('fields')).toContain(
        'quality_score,rejected_reason,last_updated_time',
      );
      expect(url.searchParams.has('access_token')).toBe(false);
      expect(options.method ?? 'GET').toBe('GET');
      expect(options.redirect).toBe('error');
      expect(options.headers).toEqual({ Authorization: `Bearer ${token}` });
    }
    expect(requests[1][0].searchParams.get('after')).toBe('cursor');
  });

  it('does not return a partial management catalog when pagination is incomplete, cyclic, or denied', async () => {
    const template = {
      id: '1',
      name: 'offer',
      language: 'es_PE',
      category: 'MARKETING',
      status: 'PENDING',
    };
    const params = { wabaId: '456', accessToken: token };
    const paging = {
      next: 'https://graph.facebook.com/next',
      cursors: { after: 'cursor' },
    };
    fetchMock.mockResolvedValueOnce(
      respond({ data: [template], paging: { next: paging.next } }),
    );
    await expect(
      client.listMessageTemplateCatalog(params),
    ).resolves.toMatchObject({ ok: false });
    fetchMock
      .mockResolvedValueOnce(respond({ data: [template], paging }))
      .mockResolvedValueOnce(respond({ data: [], paging }));
    await expect(
      client.listMessageTemplateCatalog(params),
    ).resolves.toMatchObject({ ok: false });
    fetchMock
      .mockResolvedValueOnce(respond({ data: [template], paging }))
      .mockResolvedValueOnce(
        respond({ error: { code: 200, message: 'private message' } }, false),
      );
    const result = await client.listMessageTemplateCatalog(params);
    expect(result.ok).toBe(false);
    expect(result.templates).toBeUndefined();
    expect(result.error).toContain('Meta 200');
    expect(result.error).not.toContain('private message');
  });

  it('rejects an invalid WABA and malformed catalog records', async () => {
    await expect(
      client.listMessageTemplateCatalog({
        wabaId: '../messages',
        accessToken: token,
      }),
    ).resolves.toMatchObject({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(respond({ data: [{ id: '1' }] }));
    await expect(
      client.listMessageTemplateCatalog({ wabaId: '456', accessToken: token }),
    ).resolves.toMatchObject({ ok: false });
  });

  it('omits components for zero parameters and includes names only for named templates', async () => {
    fetchMock.mockResolvedValue(respond({ messages: [{ id: 'wamid-fixture' }] }));
    await client.sendTemplateMessage(params);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).template).toEqual({ name: 'follow_up', language: { code: 'es_PE' } });
    await client.sendTemplateMessage({ ...params, bodyParameters: ['Cliente'], bodyParameterNames: ['first_name'] });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).template.components[0].parameters[0]).toEqual({ type: 'text', text: 'Cliente', parameter_name: 'first_name' });
  });

  it('reports actionable codes without exposing raw Meta diagnostics', async () => {
    fetchMock.mockResolvedValue(respond({ error: { code: 132001, message: 'sensitive diagnostic' } }, false));
    const result = await client.sendTemplateMessage(params);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('132001');
    expect(result.error).toContain('idioma');
    expect(result.error).not.toContain('sensitive diagnostic');
  });

  it('does not claim acceptance without a message id or use placeholder catalogs', async () => {
    fetchMock.mockResolvedValue(respond({}));
    expect((await client.sendTemplateMessage(params)).ok).toBe(false);
    fetchMock.mockClear();
    expect((await client.listMessageTemplates({ wabaId: '456', accessToken: 'placeholder' })).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
