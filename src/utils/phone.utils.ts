export function normalizeAlgerianPhone(phone: string): string | null {
  if (!phone) return null;
  // Remove all non-digit characters
  let digits = phone.replace(/\D/g, '');
  // Handle Algerian numbers
  if (digits.startsWith('00213')) digits = digits.slice(2);
  if (digits.startsWith('213')) return digits;
  if (digits.startsWith('0')) return '213' + digits.slice(1);
  if (digits.length === 9) return '213' + digits;
  return digits;
}

/**
 * Valid Algerian numbers once normalized (213 prefix):
 * mobiles 05/06/07 + 8 digits, landlines 02/03/04 + 7 digits.
 */
export function isValidAlgerianPhone(phone: string): boolean {
  const normalized = normalizeAlgerianPhone(phone);
  return !!normalized && /^213([567]\d{8}|[234]\d{7})$/.test(normalized);
}

/** "213555123456" → "0555 12 34 56" (how Algerian sellers read and dial numbers) */
export function formatAlgerianPhone(phone: string): string {
  const n = normalizeAlgerianPhone(phone);
  if (!n || !n.startsWith('213')) return phone;
  const local = '0' + n.slice(3);
  return local.length === 10
    ? `${local.slice(0, 4)} ${local.slice(4, 6)} ${local.slice(6, 8)} ${local.slice(8)}`
    : local;
}
