import {
  campaignContentRequirements,
  validCampaignMediaUrl,
  validateCampaignContent,
} from './marketing-campaign-content';

describe('Campaign template content', () => {
  it('keeps the same positional variable separate in the header and body', () => {
    const requirements = campaignContentRequirements({
      components: [
        { type: 'HEADER', format: 'TEXT', text: 'Oferta {{1}}' },
        { type: 'BODY', text: 'Usa {{1}} y repite {{1}}' },
      ],
    });
    expect(requirements.variables.map(({ key }) => key)).toEqual([
      'HEADER:1',
      'BODY:1',
    ]);
    const result = validateCampaignContent(
      requirements,
      [
        { key: 'HEADER:1', value: 'de prueba' },
        { key: 'BODY:1', value: 'TEST' },
      ],
      null,
      null,
    );
    expect(result).toEqual({
      issues: [],
      preview: {
        header: 'Oferta de prueba',
        body: 'Usa TEST y repite TEST',
        mediaFormat: null,
      },
    });
  });

  it.each(['IMAGE', 'VIDEO', 'DOCUMENT'] as const)(
    'validates a synthetic %s media reference',
    (format) => {
      const requirements = campaignContentRequirements({
        components: [
          { type: 'HEADER', format },
          { type: 'BODY', text: 'Promoción de prueba' },
        ],
      });
      expect(
        validateCampaignContent(
          requirements,
          [],
          format,
          'https://assets.example.test/fixture',
        ).issues,
      ).toEqual([]);
      expect(
        validateCampaignContent(requirements, [], null, null).issues,
      ).toMatchObject([{ code: 'TEMPLATE_MEDIA_REQUIRED' }]);
    },
  );

  it('rejects malformed markers, unsupported headers and non-HTTPS media references', () => {
    const requirements = campaignContentRequirements({
      components: [
        { type: 'HEADER', format: 'LOCATION' },
        { type: 'BODY', text: 'Hola {{cliente incompleto}}' },
      ],
    });
    expect(
      validateCampaignContent(requirements, [], null, null).issues,
    ).toMatchObject([{ code: 'TEMPLATE_CONTENT_UNSUPPORTED' }]);
    expect(
      validCampaignMediaUrl('https://user:password@assets.example.test/media'),
    ).toBe(false);
    expect(validCampaignMediaUrl('data:image/png;base64,example')).toBe(false);
  });
});
