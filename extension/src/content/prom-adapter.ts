import {
  extractPhoneFromElement,
  extractPhoneNearLabels,
  looksLikeOrderDetailUrl,
  type MarketplaceAdapter
} from "./marketplace-adapter";
import type { BuyerContact } from "../shared/types";

const BUYER_CONTAINERS = [
  "[data-qaid*='client' i]",
  "[data-qaid*='customer' i]",
  "[data-qaid*='phone' i]",
  "[data-testid*='customer']",
  "[data-testid*='buyer']",
  "[class*='customer']",
  "[class*='buyer']",
  "[class*='client']",
  "[class*='order-info' i]",
  "[class*='order-details' i]",
  "main"
];

export class PromAdapter implements MarketplaceAdapter {
  readonly marketplace = "prom" as const;

  matchesCurrentPage(): boolean {
    return location.hostname === "my.prom.ua" || location.pathname.startsWith("/cabinet/");
  }

  findContacts(): BuyerContact[] {
    const phone = this.findPhone();
    return phone ? [{ role: "buyer", label: "Покупець", phone }] : [];
  }

  private findPhone(): string | null {
    const recipientPhone = extractPhoneNearLabels(document, [
      /^телефон\s+(?:получателя|отримувача)$/i,
      /^телефон\s+(?:покупателя|покупця)$/i
    ]);
    if (recipientPhone) return recipientPhone;

    const phones = new Set<string>();
    for (const selector of BUYER_CONTAINERS) {
      for (const container of document.querySelectorAll(selector)) {
        const phone = extractPhoneFromElement(container);
        if (phone) phones.add(phone);
      }
      if (phones.size > 1) return null;
    }
    return phones.size === 1 ? Array.from(phones)[0] : null;
  }

  pageIdentity(): string {
    return `${location.pathname}${location.search}`;
  }

  shouldOfferManualCheck(): boolean {
    return looksLikeOrderDetailUrl(new URL(location.href));
  }
}
