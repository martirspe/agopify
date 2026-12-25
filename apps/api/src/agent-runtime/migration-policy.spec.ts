import { describeModeChange } from './migration-policy';

describe('describeModeChange', () => {
  it('normalizes historical mode and flags shadow-to-live changes', () => {
    expect(describeModeChange('shadow', 'ai_core').risk).toBe('medium');
    expect(describeModeChange('ai_core', 'legacy').risk).toBe('low');
    expect(describeModeChange('inherit', 'shadow').risk).toBe('low');
  });
});
