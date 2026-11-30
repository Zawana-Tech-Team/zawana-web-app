/** Accept local and international contact numbers without dropping leading zeroes. */
export function isValidCustomerPhone(value: string) {
  const phone = value.trim();
  const digits = phone.replace(/\D/g, '');
  return phone.length <= 30 && /^\+?[\d\s().-]+$/.test(phone) && digits.length >= 7 && digits.length <= 15;
}
