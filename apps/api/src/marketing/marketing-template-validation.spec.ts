import { validateTemplateDraft } from './marketing-template-validation';

const draft = {
  revision: 3,
  requestedCategory: 'MARKETING' as const,
  header: null,
  body: 'Hola {{nombre}}, tenemos novedades para ti.',
  footer: null,
  buttons: [],
  variableExamples: [{ variable: 'nombre', value: 'Ana' }],
};

describe('validateTemplateDraft', () => {
  it('accepts a named parameter and reports the inspected revision', () => {
    expect(validateTemplateDraft(draft)).toEqual({
      revision: 3,
      valid: true,
      parameterFormat: 'NAMED',
      issues: [],
    });
  });

  it('validates positions separately in each component', () => {
    expect(
      validateTemplateDraft({
        ...draft,
        header: 'Hola {{1}}',
        body: 'Tu pedido {{1}} contiene {{2}} artículos.',
        variableExamples: [
          { variable: '1', value: '101' },
          { variable: '2', value: '3' },
        ],
      }),
    ).toMatchObject({ valid: true, parameterFormat: 'POSITIONAL' });
  });

  it('distinguishes blockers, warnings and recommendations', () => {
    const result = validateTemplateDraft({
      ...draft,
      header: '{{3}} {{4}}',
      body: '{{nombre}} recibió su compra {{ 1 }}',
      footer: 'Gracias {{nombre}}',
      buttons: [{ type: 'QUICK_REPLY', text: '{{nombre}}' }],
      variableExamples: [{ variable: 'otro', value: 'Ejemplo' }],
    });
    expect(result.valid).toBe(false);
    expect(result.parameterFormat).toBeNull();
    expect(result.issues).toEqual(
      expect.arrayContaining([
        { severity: 'ERROR', field: 'header', code: 'POSITIONAL_SEQUENCE' },
        { severity: 'ERROR', field: 'header', code: 'HEADER_VARIABLE_LIMIT' },
        { severity: 'ERROR', field: 'body', code: 'INVALID_PLACEHOLDER' },
        {
          severity: 'ERROR',
          field: 'footer',
          code: 'PLACEHOLDERS_UNSUPPORTED',
        },
        {
          severity: 'ERROR',
          field: 'buttons',
          code: 'PLACEHOLDERS_UNSUPPORTED',
        },
        {
          severity: 'ERROR',
          field: 'variableExamples',
          code: 'MIXED_PARAMETER_FORMAT',
        },
        {
          severity: 'ERROR',
          field: 'variableExamples',
          code: 'MISSING_VARIABLE_EXAMPLES',
        },
        { severity: 'WARNING', field: 'body', code: 'PLACEHOLDER_AT_EDGE' },
        {
          severity: 'RECOMMENDATION',
          field: 'variableExamples',
          code: 'UNUSED_VARIABLE_EXAMPLES',
        },
      ]),
    );
  });

  it.each([0, 91, 2.5])(
    'rejects invalid expiration %s',
    (otpExpirationMinutes) => {
      expect(
        validateTemplateDraft({
          ...draft,
          requestedCategory: 'AUTHENTICATION',
          body: '',
          variableExamples: [],
          otpButtonText: 'Copiar código',
          otpExpirationMinutes,
        }).issues,
      ).toEqual([
        {
          severity: 'ERROR',
          field: 'otpExpirationMinutes',
          code: 'OTP_EXPIRATION_INVALID',
        },
      ]);
    },
  );

  it('rejects mixed authentication components', () => {
    const result = validateTemplateDraft({
      ...draft,
      requestedCategory: 'AUTHENTICATION',
      mediaHeader: 'IMAGE',
      otpButtonText: '{{1}}',
      otpExpirationMinutes: 10,
      buttons: [{ type: 'QUICK_REPLY' }],
      footer: 'Oferta',
    });
    expect(result.valid).toBe(false);
    expect(result.issues.map((issue) => issue.field)).toEqual([
      'otpButtonText',
      'header',
      'body',
      'footer',
      'buttons',
      'variableExamples',
    ]);
  });

  it('requires OTP configuration for authentication', () => {
    expect(
      validateTemplateDraft({
        ...draft,
        requestedCategory: 'AUTHENTICATION',
        body: '  ',
        variableExamples: [],
      }).issues.map((issue) => issue.code),
    ).toEqual(['OTP_BUTTON_TEXT_INVALID', 'OTP_EXPIRATION_INVALID']);
  });
});
