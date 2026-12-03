export const sanitizePhoneDigits = (phone?: string): string => {
  if (!phone) return '';
  return phone.replace(/\D/g, '').slice(0, 15);
};

export const buildTelUrl = (phone?: string): string | null => {
  const digits = sanitizePhoneDigits(phone);
  if (digits.length < 6) return null;
  return `tel:${digits}`;
};

export const buildWhatsAppUrl = (phone?: string, message?: string): string | null => {
  const digits = sanitizePhoneDigits(phone);
  if (digits.length < 6) return null;
  const normalized = digits.length === 9 ? `51${digits}` : digits;
  const encoded = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/${normalized}${encoded}`;
};

export interface PasswordStrengthResult {
  isValid: boolean;
  score: 0 | 1 | 2 | 3;
  label: string;
  color: string;
  hint?: string;
}

export const evaluatePasswordStrength = (password: string): PasswordStrengthResult => {
  const trimmed = password.trim();
  if (!trimmed) {
    return {
      isValid: false,
      score: 0,
      label: '',
      color: '#CBD5E1',
      hint: 'Mínimo 8 caracteres con letras y números',
    };
  }

  const hasMinLen = trimmed.length >= 8;
  const hasLetter = /[A-Za-z]/.test(trimmed);
  const hasNumber = /\d/.test(trimmed);
  const hasUpperAndSymbol = /[A-Z]/.test(trimmed) || /[^A-Za-z0-9]/.test(trimmed);

  if (!hasMinLen || !hasLetter || !hasNumber) {
    return {
      isValid: false,
      score: 1,
      label: 'Débil',
      color: '#DC2626',
      hint: 'Usa al menos 8 caracteres combinando letras y números',
    };
  }

  if (trimmed.length >= 10 && hasUpperAndSymbol) {
    return {
      isValid: true,
      score: 3,
      label: 'Fuerte',
      color: '#059669',
    };
  }

  return {
    isValid: true,
    score: 2,
    label: 'Buena',
    color: '#D97706',
  };
};
