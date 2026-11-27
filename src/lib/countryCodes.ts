export interface CountryDialOption {
  iso: string;
  name: string;
  dialCode: string;
}

export const COUNTRY_DIAL_OPTIONS: CountryDialOption[] = [
  { iso: 'UG', name: 'Uganda', dialCode: '+256' },
  { iso: 'US', name: 'United States', dialCode: '+1' },
  { iso: 'GB', name: 'United Kingdom', dialCode: '+44' },
  { iso: 'KE', name: 'Kenya', dialCode: '+254' },
  { iso: 'TZ', name: 'Tanzania', dialCode: '+255' },
  { iso: 'RW', name: 'Rwanda', dialCode: '+250' },
  { iso: 'NG', name: 'Nigeria', dialCode: '+234' },
  { iso: 'ZA', name: 'South Africa', dialCode: '+27' },
  { iso: 'GH', name: 'Ghana', dialCode: '+233' },
  { iso: 'IN', name: 'India', dialCode: '+91' },
  { iso: 'CA', name: 'Canada', dialCode: '+1' },
  { iso: 'AE', name: 'United Arab Emirates', dialCode: '+971' },
  { iso: 'DE', name: 'Germany', dialCode: '+49' },
  { iso: 'FR', name: 'France', dialCode: '+33' },
  { iso: 'AU', name: 'Australia', dialCode: '+61' },
  { iso: 'BR', name: 'Brazil', dialCode: '+55' },
];

export function composeE164Phone(dialCode: string, rawPhone: string): string {
  const trimmed = rawPhone.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('+')) {
    return `+${trimmed.slice(1).replace(/\D/g, '')}`;
  }
  const cleanDial = `+${dialCode.replace(/\D/g, '')}`;
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    return `+${digits.slice(2)}`;
  }
  const dialDigits = cleanDial.slice(1);
  if (digits.startsWith(dialDigits) && digits.length > dialDigits.length + 5) {
    return `+${digits}`;
  }
  const withoutLeadingZero = digits.replace(/^0+/, '');
  return `${cleanDial}${withoutLeadingZero}`;
}
