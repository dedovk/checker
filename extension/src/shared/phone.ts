const UKRAINE_COUNTRY_CODE = "380";

export function normalizeUkrainianPhone(value: string): string | null {
  let digits = value.replace(/\D/g, "");
  if (digits.length === 14 && digits.startsWith("00380")) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("0")) digits = `38${digits}`;
  return digits.length === 12 && digits.startsWith(UKRAINE_COUNTRY_CODE) ? digits : null;
}

export function toLocalPhone(value: string): string | null {
  const normalized = normalizeUkrainianPhone(value);
  return normalized ? `0${normalized.slice(UKRAINE_COUNTRY_CODE.length)}` : null;
}

export function maskUkrainianPhone(value: string): string {
  const local = toLocalPhone(value);
  return local ? `${local.slice(0, 3)}***${local.slice(-4)}` : "Номер знайдено";
}
