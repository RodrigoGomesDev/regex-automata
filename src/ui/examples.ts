export interface Example {
  name: string;
  pattern: string;
  input: string;
}

export const EXAMPLES: readonly Example[] = [
  { name: 'Classic (a|b)*abb', pattern: '(a|b)*abb', input: 'babaabb' },
  { name: 'Hex color', pattern: '#[0-9a-fA-F]{6}', input: 'bg #0b0b0d, accent #8b7bff' },
  { name: 'Email-ish', pattern: '[\\w.]+@\\w+\\.[a-z]{2,4}', input: 'ana.lima@mail.com, bob@site.io' },
  { name: 'Decimal number', pattern: '-?\\d+(\\.\\d{1,2})?', input: 'pay 42.50 or -7 now' },
  { name: 'Year range', pattern: '(19|20)\\d{2}', input: '1998, 2026 and 2150' },
  { name: 'Multiples of 3 (binary)', pattern: '(0|1(01*0)*1)*', input: '1001' },
  { name: 'Quoted string', pattern: '"[^"\\n]*"', input: 'say "hello" and "bye"' },
  { name: 'Anchored ID', pattern: '^[A-Z]{2}-\\d{3,4}$', input: 'RG-2026' },
];
