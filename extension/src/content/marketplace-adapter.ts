import type { BuyerContact, Marketplace } from "../shared/types";
import { normalizeUkrainianPhone } from "../shared/phone";

export interface MarketplaceAdapter {
  readonly marketplace: Marketplace;
  matchesCurrentPage(): boolean;
  findContacts(): BuyerContact[];
  pageIdentity(): string;
  shouldOfferManualCheck(): boolean;
}

export function looksLikeOrderDetailUrl(url: URL): boolean {
  return /\/(?:order|orders)(?:\/(?:view|edit|details?))?\/\d+/i.test(url.pathname)
    || /[?&](?:id|order_id)=\d+/i.test(url.search);
}

export const PHONE_PATTERN = /(?:\+?38[\s()-]*)?0(?:[\s()-]*\d){9}/g;

const PHONE_LABEL_PATTERN = /(?:телефон(?:у|а)?|номер\s+телефону|мобільний|мобильный|phone)/i;
const PHONE_VALUE_SELECTORS = [
  "a[href^='tel:']",
  "input[type='tel']",
  "input[name*='phone' i]",
  "input[name*='telefon' i]",
  "input[id*='phone' i]",
  "input[id*='telefon' i]",
  "[data-phone]",
  "[data-testid*='phone' i]",
  "[data-qaid*='phone' i]",
  "[data-qaid*='telefon' i]",
  "[class*='phone' i]",
  "[class*='telefon' i]",
  "[aria-label*='телефон' i]",
  "[aria-label*='phone' i]"
].join(",");

export function extractPhoneFromElement(root: ParentNode): string | null {
  const candidates = new Set<string>();

  for (const element of root.querySelectorAll<HTMLElement>(PHONE_VALUE_SELECTORS)) {
    const values = [
      element.textContent,
      element.getAttribute("href")?.replace(/^tel:/i, ""),
      element.getAttribute("value"),
      element.getAttribute("data-phone"),
      element.getAttribute("aria-label"),
      element.getAttribute("title")
    ];
    if (element.tagName === "INPUT" || element.tagName === "TEXTAREA") {
      values.push((element as HTMLInputElement | HTMLTextAreaElement).value);
    }
    addCandidates(candidates, values);
  }

  const labels = Array.from(
    root.querySelectorAll<HTMLElement>("label, dt, th, span, p, [class*='label' i]")
  ).filter((element) => {
    const text = element.textContent?.trim() ?? "";
    return text.length <= 160 && PHONE_LABEL_PATTERN.test(text);
  });

  for (const label of labels) {
    const labelControl = label.tagName === "LABEL"
      ? (label as HTMLLabelElement).control
      : null;
    if (labelControl) {
      const control = labelControl as HTMLInputElement;
      addCandidates(candidates, [control.value, control.getAttribute("value")]);
    }

    const nearbyElements = [
      label,
      label.nextElementSibling,
      label.previousElementSibling,
      label.parentElement,
      label.closest("div, li, tr, section")
    ].filter((element): element is Element => Boolean(element));

    for (const candidate of nearbyElements) {
      addCandidates(candidates, [
        candidate.textContent,
        candidate.getAttribute("value"),
        candidate.getAttribute("data-phone"),
        candidate.getAttribute("aria-label")
      ]);
      for (const control of candidate.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        "input, textarea"
      )) {
        addCandidates(candidates, [control.value, control.getAttribute("value")]);
      }
    }
  }

  // Final fallback for order detail containers whose UI has no semantic phone
  // attributes. We still accept the result only when there is exactly one
  // unique Ukrainian phone number, so list pages are not guessed.
  const rootText = root.nodeType === 9
    ? (root as Document).documentElement?.textContent
    : root.textContent;
  addCandidates(candidates, [rootText]);

  return candidates.size === 1 ? Array.from(candidates)[0] : null;
}

export function extractPhoneNearLabels(
  root: ParentNode,
  labelPatterns: RegExp[]
): string | null {
  const resolved = new Set<string>();
  const elements = root.querySelectorAll<HTMLElement>("label, dt, th, span, p, div");

  for (const element of elements) {
    const labelText = element.textContent?.replace(/\s+/g, " ").trim() ?? "";
    if (labelText.length > 100 || !labelPatterns.some((pattern) => pattern.test(labelText))) {
      continue;
    }

    const nearby = [element, element.nextElementSibling, element.previousElementSibling];
    let ancestor = element.parentElement;
    for (let depth = 0; depth < 4 && ancestor; depth += 1) {
      nearby.push(ancestor);
      ancestor = ancestor.parentElement;
    }

    for (const candidate of nearby) {
      if (!candidate) continue;
      const phones = phonesFromElement(candidate);
      if (phones.size === 1) {
        resolved.add(Array.from(phones)[0]);
        break;
      }
    }
  }

  return resolved.size === 1 ? Array.from(resolved)[0] : null;
}

export function extractPhoneBetweenLabels(
  root: ParentNode,
  startPatterns: RegExp[],
  stopPatterns: RegExp[]
): string | null {
  const documentRoot = root.nodeType === 9 ? root as Document : root.ownerDocument;
  const text = documentRoot?.body?.innerText
    || documentRoot?.body?.textContent
    || root.textContent
    || "";

  for (const startPattern of startPatterns) {
    const start = firstMatch(text, startPattern);
    if (!start) continue;
    let segment = text.slice(start.index + start.match.length, start.index + start.match.length + 500);

    const stopIndexes = stopPatterns
      .map((pattern) => firstMatch(segment, pattern)?.index)
      .filter((index): index is number => index != null);
    if (stopIndexes.length) segment = segment.slice(0, Math.min(...stopIndexes));

    const phone = extractPhoneFromText(segment);
    if (phone) return phone;
  }
  return null;
}

export function extractPhoneFromText(text: string): string | null {
  const matches = text.match(PHONE_PATTERN) ?? [];
  for (const match of matches) {
    const phone = cleanCandidate(match);
    if (phone) return phone;
  }
  return null;
}

export function cleanCandidate(value: string): string | null {
  return normalizeUkrainianPhone(value);
}

function addCandidates(candidates: Set<string>, values: Array<string | null | undefined>): void {
  for (const value of values) {
    if (!value) continue;
    for (const match of value.match(PHONE_PATTERN) ?? []) {
      const phone = cleanCandidate(match);
      if (phone) candidates.add(phone);
    }
  }
}

function phonesFromElement(element: Element): Set<string> {
  const phones = new Set<string>();
  addCandidates(phones, [
    element.textContent,
    element.getAttribute("href")?.replace(/^tel:/i, ""),
    element.getAttribute("value"),
    element.getAttribute("data-phone"),
    element.getAttribute("aria-label"),
    element.getAttribute("title")
  ]);
  for (const control of element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    "input, textarea"
  )) {
    addCandidates(phones, [control.value, control.getAttribute("value")]);
  }
  return phones;
}

function firstMatch(text: string, pattern: RegExp): { index: number; match: string } | null {
  const flags = pattern.flags.replace("g", "");
  const match = new RegExp(pattern.source, flags).exec(text);
  return match ? { index: match.index, match: match[0] } : null;
}
