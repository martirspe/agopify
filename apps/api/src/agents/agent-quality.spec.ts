import { computeAgentQuality } from './agent-quality';

describe('agent setup progress', () => {
  it('does not require optional scripts, personality, or sales journeys', () => {
    const quality = computeAgentQuality({
      name: 'Valeria',
      companyName: 'Marrso',
      companyDescription: 'Productos de cuidado personal para el día a día.',
    }, { publishedFaqs: 1 });

    expect(quality.score).toBe(quality.max);
    expect(quality.missingHints).toEqual([]);
  });
});
