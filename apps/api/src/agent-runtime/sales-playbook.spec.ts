import { buildAgentPrompt, toPersonality } from './sales-playbook';

describe('sales playbook prompt', () => {
  const base = toPersonality(null);

  it('includes the core sales method independently of selected techniques', () => {
    const prompt = buildAgentPrompt({
      ...base,
      name: 'Valeria',
      companyName: 'Marrso',
      salesTechniques: ['alternative_close'],
    });
    expect(prompt).toContain('Eres Valeria');
    expect(prompt).toContain('MÉTODO DE VENTA');
    expect(prompt).toContain('Cierre por alternativa');
    expect(prompt).toContain('Escasez real');
  });

  it('replaces the persona in custom mode but keeps the system guardrails', () => {
    const prompt = buildAgentPrompt({
      ...base,
      promptMode: 'custom',
      customPrompt: 'Vende como un sommelier.',
      catalogOnlyFacts: true,
      neverOfferDiscount: true,
    });
    expect(prompt).toContain('Vende como un sommelier.');
    expect(prompt).toContain('MÉTODO DE VENTA');
    expect(prompt).toContain('REGLAS DEL SISTEMA');
    expect(prompt).toContain('Nunca inventes precios');
    expect(prompt).toContain('Nunca inventes descuentos');
  });

  it('falls back to the guided persona when custom mode has an empty prompt', () => {
    const prompt = buildAgentPrompt({ ...base, promptMode: 'custom', customPrompt: '  ' });
    expect(prompt).toContain('MÉTODO DE VENTA');
  });

  it('keeps all sales techniques available with an empty legacy selection', () => {
    const prompt = buildAgentPrompt({ ...base, salesTechniques: [] });
    expect(prompt).toContain('Descubrimiento:');
    expect(prompt).toContain('Venta cruzada:');
    expect(prompt).toContain('Venta de mayor valor:');
    expect(prompt).toContain('Urgencia honesta:');
    expect(prompt).toContain('Rescate de indecisos:');
  });

  it('keeps commercial guardrails even when old settings are disabled', () => {
    const prompt = buildAgentPrompt({
      ...base,
      catalogOnlyFacts: false,
      neverOfferDiscount: false,
      neverInventShipping: false,
    });
    expect(prompt).toContain('Nunca inventes precios');
    expect(prompt).toContain('Nunca inventes descuentos');
    expect(prompt).toContain('Nunca inventes plazos ni costos de envío');
  });
});
