export const SEC_COMPLIANCE_DISCLAIMER =
  'Informational purposes only. Not investment, financial, or trading advice. Past performance and analyst consensus estimates are not indicative of future market results.';

const FORBIDDEN_PRESCRIPTIVE_PATTERNS: RegExp[] = [
  /\bbuy\s+now\b/i,
  /\bsell\s+now\b/i,
  /\bsell\s+short\b/i,
  /\bguaranteed\s+(return|profit|upside|gain)/i,
  /\byou\s+should\s+(buy|sell|short|invest)\b/i,
  /\bstrong\s+recommendation\s+to\s+(buy|sell)\b/i,
  /\brisk-free\b/i,
  /\bwill\s+definitely\s+(rise|fall|rally|crash)\b/i,
];

export function evaluateComplianceGuardrails(text: string): {
  passed: boolean;
  violations: string[];
} {
  const violations: string[] = [];
  for (const pattern of FORBIDDEN_PRESCRIPTIVE_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      violations.push(match[0]);
    }
  }
  return {
    passed: violations.length === 0,
    violations,
  };
}

export function withDisclaimer<T extends Record<string, unknown>>(
  payload: T
): T & { _disclaimer: string } {
  return {
    ...payload,
    _disclaimer: SEC_COMPLIANCE_DISCLAIMER,
  };
}
