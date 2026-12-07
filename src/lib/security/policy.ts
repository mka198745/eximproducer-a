import type { SettingsMap } from "@/lib/settings";
import { defaultSettings } from "@/lib/settings";

// ---------------------------------------------------------------------------
// Parola politikası (Bölüm 30 — güvenli parola saklama & brute force)
// Eşikler organizasyon ayarlarından (system_settings) okunur.
// ---------------------------------------------------------------------------

// EN yaygın sızdırılmış/zayıf parolalar + Türkçe klavye desenleri.
const COMMON_PASSWORDS = new Set([
  "password",
  "password1",
  "password123",
  "123456",
  "12345678",
  "123456789",
  "1234567890",
  "qwerty",
  "qwerty123",
  "qwertyuiop",
  "111111",
  "abc123",
  "letmein",
  "welcome",
  "welcome1",
  "admin",
  "admin123",
  "administrator",
  "eximera",
  "eximera2025",
  "eximera2025!",
  "parola",
  "parola123",
  "sifre",
  "sifre123",
  "şifre",
  "şifre123",
  "deneme",
  "deneme123",
  "merhaba",
  "merhaba123",
  "anadolu2025",
]);

const SEQUENTIAL_PATTERNS = [/^(?:0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef)/i];

export interface PasswordPolicyResult {
  ok: boolean;
  errors: string[];
  usedDefaults: SettingsMap;
}

export function validatePassword(
  password: string,
  options: {
    settings?: SettingsMap;
    email?: string;
    fullName?: string;
  } = {}
): PasswordPolicyResult {
  const settings = options.settings ?? defaultSettings();
  const minLength = Number(settings.password_min_length ?? 10);
  const requireComplexity = Boolean(settings.password_require_complexity ?? true);
  const errors: string[] = [];
  const value = password ?? "";

  if (value.length < minLength) {
    errors.push(`Parola en az ${minLength} karakter olmalıdır.`);
  }
  if (value.length > 128) {
    errors.push("Parola en fazla 128 karakter olabilir.");
  }

  if (requireComplexity) {
    if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(value)) {
      errors.push("Parola en az bir harf içermelidir.");
    }
    if (!/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(value)) {
      errors.push("Parola en az bir sayı veya özel karakter içermelidir.");
    }
  }

  if (COMMON_PASSWORDS.has(value.toLowerCase())) {
    errors.push("Bu parola yaygın olarak kullanılıyor; lütfen farklı bir parola seçin.");
  }

  for (const pattern of SEQUENTIAL_PATTERNS) {
    if (pattern.test(value)) {
      errors.push("Ardışık karakter dizileri (1234, abcd) parola olarak kullanılamaz.");
      break;
    }
  }

  const localPart = (options.email ?? "").split("@")[0]?.toLowerCase() ?? "";
  if (localPart.length >= 4 && value.toLowerCase().includes(localPart)) {
    errors.push("Parola e-posta adresinizin bir bölümünü içeremez.");
  }

  const nameTokens = (options.fullName ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 4);
  if (nameTokens.some((token) => value.toLowerCase().includes(token))) {
    errors.push("Parola adınızı veya soyadınızı içeremez.");
  }

  // Aynı karakterin tekrarı (ör. "aaaaaaaa11!")
  if (value.length >= 6 && /^(.)\1+$/.test(value)) {
    errors.push("Parola tek bir karakterin tekrarından oluşamaz.");
  }

  return { ok: errors.length === 0, errors, usedDefaults: settings };
}

/** Parola gücü göstergesi (0–100) — UI'de ölçer olarak kullanılabilir. */
export function passwordStrength(password: string): number {
  if (!password) return 0;
  let score = Math.min(40, password.length * 4);
  if (/[a-z]/.test(password)) score += 10;
  if (/[A-Z]/.test(password)) score += 15;
  if (/[0-9]/.test(password)) score += 15;
  if (/[^A-Za-z0-9]/.test(password)) score += 20;
  if (COMMON_PASSWORDS.has(password.toLowerCase())) score = Math.min(score, 15);
  return Math.max(0, Math.min(100, score));
}
