export function normalizeAlgerianPhone(phone: string): string | null {
  if (!phone) return null;
  // Remove all non-digit characters
  let digits = phone.replace(/\D/g, '');
  // Handle Algerian numbers
  if (digits.startsWith('213')) return digits;
  if (digits.startsWith('0')) return '213' + digits.slice(1);
  if (digits.length === 9) return '213' + digits;
  return digits;
}
