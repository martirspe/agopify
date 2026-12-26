import { toMetaTemplateCreatePayload } from './marketing-template-meta-payload';

const draft = {
  name: 'pedido_actualizado',
  language: 'es_PE',
  requestedCategory: 'UTILITY' as const,
  header: 'Hola {{nombre}}',
  body: 'Tu pedido {{codigo}} está listo.',
  footer: 'Gracias por tu compra.',
  buttons: [
    { type: 'QUICK_REPLY' as const, text: 'Ver pedido' },
    {
      type: 'URL' as const,
      text: 'Abrir tienda',
      destination: 'https://tienda.example',
    },
    {
      type: 'PHONE_NUMBER' as const,
      text: 'Llamar',
      destination: '+51987654321',
    },
  ],
  variableExamples: [
    { variable: 'nombre', value: 'Lucía' },
    { variable: 'codigo', value: 'PED-42' },
  ],
};

describe('Meta template request payload', () => {
  it('serializes authentication without a code or custom message text', () => {
    const authentication = {
      ...draft,
      requestedCategory: 'AUTHENTICATION' as const,
      header: null,
      body: '',
      footer: null,
      buttons: [],
      variableExamples: [],
      parameterFormat: null,
      otpButtonText: 'Copiar código',
      otpExpirationMinutes: 10,
    };
    expect(toMetaTemplateCreatePayload(authentication)).toEqual({
      name: draft.name,
      language: draft.language,
      category: 'AUTHENTICATION',
      components: [
        { type: 'BODY', add_security_recommendation: true },
        { type: 'FOOTER', code_expiration_minutes: 10 },
        {
          type: 'BUTTONS',
          buttons: [
            { type: 'OTP', otp_type: 'COPY_CODE', text: 'Copiar código' },
          ],
        },
      ],
    });
    expect(() =>
      toMetaTemplateCreatePayload({ ...authentication, body: '123456' }),
    ).toThrow();
  });

  it('maps positional examples and the editor-supported text components', () => {
    expect(
      toMetaTemplateCreatePayload({ ...draft, parameterFormat: 'POSITIONAL' }),
    ).toEqual({
      name: 'pedido_actualizado',
      language: 'es_PE',
      category: 'UTILITY',
      parameter_format: 'POSITIONAL',
      components: [
        {
          type: 'HEADER',
          format: 'TEXT',
          text: 'Hola {{nombre}}',
          example: { header_text: ['Lucía'] },
        },
        {
          type: 'BODY',
          text: 'Tu pedido {{codigo}} está listo.',
          example: { body_text: [['PED-42']] },
        },
        { type: 'FOOTER', text: 'Gracias por tu compra.' },
        {
          type: 'BUTTONS',
          buttons: [
            { type: 'QUICK_REPLY', text: 'Ver pedido' },
            {
              type: 'URL',
              text: 'Abrir tienda',
              url: 'https://tienda.example',
            },
            {
              type: 'PHONE_NUMBER',
              text: 'Llamar',
              phone_number: '+51987654321',
            },
          ],
        },
      ],
    });
  });

  it.each([
    ['IMAGE', 'synthetic-review-image-v1'],
    ['VIDEO', 'synthetic-review-video-v1'],
    ['DOCUMENT', 'synthetic-review-document-v1'],
  ] as const)('maps %s to a synthetic header handle', (format, handle) => {
    expect(
      toMetaTemplateCreatePayload({
        ...draft,
        header: null,
        mediaHeader: format,
        parameterFormat: 'NAMED',
      }).components[0],
    ).toEqual({
      type: 'HEADER',
      format,
      example: { header_handle: [handle] },
    });
  });

  it('rejects simultaneous text and multimedia headers', () => {
    expect(() =>
      toMetaTemplateCreatePayload({
        ...draft,
        mediaHeader: 'IMAGE',
        parameterFormat: 'NAMED',
      }),
    ).toThrow('Template multimedia header is invalid.');
  });

  it('maps named parameter examples and omits empty optional components', () => {
    expect(
      toMetaTemplateCreatePayload({
        ...draft,
        header: null,
        footer: null,
        buttons: [],
        parameterFormat: 'NAMED',
      }).components,
    ).toEqual([
      {
        type: 'BODY',
        text: 'Tu pedido {{codigo}} está listo.',
        example: {
          body_text_named_params: [{ param_name: 'codigo', example: 'PED-42' }],
        },
      },
    ]);
  });

  it('serializes the button suffix independently of named body examples', () => {
    const payload = toMetaTemplateCreatePayload({
      ...draft,
      parameterFormat: 'NAMED',
      buttons: [
        {
          type: 'URL_DYNAMIC',
          text: 'Ver pedido',
          destination: 'https://tienda.example/pedidos/',
          exampleSuffix: 'pedido-42',
        },
      ],
    });
    expect(payload.components.at(-1)).toEqual({
      type: 'BUTTONS',
      buttons: [
        {
          type: 'URL',
          text: 'Ver pedido',
          url: 'https://tienda.example/pedidos/{{1}}',
          example: ['https://tienda.example/pedidos/pedido-42'],
        },
      ],
    });
  });

  it.each([
    ['https://tienda.example', 'pedido-42'],
    ['https://tienda.example/pedidos/?q=/', 'pedido-42'],
    ['https://user:password@tienda.example/pedidos/', 'pedido-42'],
    ['http://tienda.example/pedidos/', 'pedido-42'],
    ['https://tienda.example/pedidos/', ''],
    ['https://tienda.example/pedidos/', '../pedido'],
    ['https://tienda.example/pedidos/', 'pedido%2F42'],
  ])(
    'rejects an invalid dynamic link %s with suffix %s',
    (destination, exampleSuffix) => {
      expect(() =>
        toMetaTemplateCreatePayload({
          ...draft,
          parameterFormat: 'NAMED',
          buttons: [
            {
              type: 'URL_DYNAMIC',
              text: 'Ver pedido',
              destination,
              exampleSuffix,
            },
          ],
        }),
      ).toThrow('Template buttons are invalid.');
    },
  );

  it('rejects a placeholder without a matching example', () => {
    expect(() =>
      toMetaTemplateCreatePayload({
        ...draft,
        variableExamples: [],
        parameterFormat: 'POSITIONAL',
      }),
    ).toThrow('Template text examples are incomplete.');
  });

  it('rejects malformed persisted button and example JSON', () => {
    expect(() =>
      toMetaTemplateCreatePayload({
        ...draft,
        buttons: [{ type: 'FLOW', text: 'Abrir' }],
        parameterFormat: 'POSITIONAL',
      }),
    ).toThrow('Template buttons are invalid.');
    expect(() =>
      toMetaTemplateCreatePayload({
        ...draft,
        variableExamples: [null],
        parameterFormat: 'POSITIONAL',
      }),
    ).toThrow('Template examples are invalid.');
  });
});
