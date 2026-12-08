import { describe, expect, it } from 'vitest';
import { findLocation } from '../lib/locations';

describe('findLocation', () => {
  it.each([
    ['Top Realtor in Paterson, NJ', 'NJ'],
    ['Homes for sale | New Jersey', 'New Jersey'],
    ['Bergen County Real Estate', 'Bergen County'],
    ['Austin TX Realtor', 'TX'],
    ['Best homes in Austin', 'Austin'],
    ['Realtor — NJ', 'NJ'],
    ['Agente de bienes raíces en Condado de Passaic', 'Condado de Passaic'],
    ['Homes in Boise, ID', 'ID'],
    ['Agent in Salem, OR', 'OR'],
  ])('%s → %s', (text, expected) => {
    expect(findLocation(text)).toBe(expected);
  });

  it.each(['Welcome home', 'Buy OR sell', 'Hi, me again', 'I am OK', 'Real estate agent', ''])('no location in "%s"', (t) => {
    expect(findLocation(t)).toBeNull();
  });
});
