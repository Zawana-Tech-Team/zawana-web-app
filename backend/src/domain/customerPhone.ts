/** Accept local and international contact numbers without dropping leading zeroes. */
export function isValidCustomerPhone(value: string) {
  const phone = value.trim();
  const digits = phone.replace(/\D/g, '');
  return phone.length <= 30 && /^\+?[\d\s().-]+$/.test(phone) && digits.length >= 7 && digits.length <= 15;
}

/** Local mobile format required by the Admin account editor. */
export const adminPhonePattern = /^09[0-9]{7,9}$/;
export const adminPhoneMessage = 'Enter a phone number starting with 09, using 9–11 digits only.';
