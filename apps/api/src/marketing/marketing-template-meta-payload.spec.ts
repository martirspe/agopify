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
