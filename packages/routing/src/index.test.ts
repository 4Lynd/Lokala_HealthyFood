import { describe, it, expect } from 'vitest';
import { VERSION } from './index';

describe('@lokala/routing', () => {
  it('module loads without error', () => {
    expect(VERSION).toBe('0.1.0');
  });
});