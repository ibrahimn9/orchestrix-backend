import { formatAlgerianPhone, isValidAlgerianPhone, normalizeAlgerianPhone } from './phone.utils';

describe('Algerian phone utils', () => {
  it.each([
    ['0555123456', '213555123456'],
    ['0555 12 34 56', '213555123456'],
    ['+213 555 12 34 56', '213555123456'],
    ['00213555123456', '213555123456'],
    ['213555123456', '213555123456'],
    ['555123456', '213555123456'],
    ['021 23 45 67', '21321234567'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeAlgerianPhone(input)).toBe(expected);
  });

  it.each(['0555123456', '0661234567', '0771234567', '+213698765432', '021234567', '031234567'])(
    'accepts %s',
    (phone) => expect(isValidAlgerianPhone(phone)).toBe(true),
  );

  it.each(['', '12345678', '0855123456', '055512345', '05551234567', '0155123456', '+33612345678', 'abc'])(
    'rejects %s',
    (phone) => expect(isValidAlgerianPhone(phone)).toBe(false),
  );

  it('formats numbers the way sellers dial them', () => {
    expect(formatAlgerianPhone('213555123456')).toBe('0555 12 34 56');
  });
});
