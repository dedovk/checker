import {
  extractPhoneFromElement,
  extractPhoneBetweenLabels,
  extractPhoneNearLabels,
  looksLikeOrderDetailUrl,
  type MarketplaceAdapter
} from "./marketplace-adapter";
import type { BuyerContact } from "../shared/types";
import { normalizeUkrainianPhone } from "../shared/phone";

const BUYER_CONTAINERS = [
  "[data-testid*='phone' i]",
  "[data-qaid*='recipient' i]",
  "[data-qaid*='customer' i]",
  "[data-qaid*='phone' i]",
  "[data-testid*='recipient']",
  "[data-testid*='customer']",
  "[class*='recipient']",
  "[class*='customer']",
  "[class*='client']",
  "[class*='order-info' i]",
  "[class*='order-details' i]",
  "main",
  "body"
];

export class RozetkaAdapter implements MarketplaceAdapter {
  readonly marketplace = "rozetka" as const;

  matchesCurrentPage(): boolean {
    return location.hostname === "seller.rozetka.com.ua"
      || location.hostname.endsWith(".seller.rozetka.com.ua")
      || location.hostname === "marketplace.rozetka.com.ua";
  }

  findContacts(): BuyerContact[] {
    return extractRozetkaContacts(document);
  }

  pageIdentity(): string {
    return `${location.pathname}${location.search}`;
  }

  shouldOfferManualCheck(): boolean {
    return location.pathname.startsWith("/main/orders/")
      || looksLikeOrderDetailUrl(new URL(location.href));
  }
}

export function extractRozetkaContacts(root: Document): BuyerContact[] {
    const segmentedRecipientPhone = extractPhoneBetweenLabels(
      root,
      [/(?:получатель|отримувач)/i],
      [/(?:заказчик|замовник)/i]
    );
    const recipientPhone = segmentedRecipientPhone ?? extractPhoneNearLabels(root, [
      /^(?:получатель|отримувач)/i,
      /^телефон\s+(?:получателя|отримувача)$/i
    ]);

    const segmentedCustomerPhone = extractPhoneBetweenLabels(
      root,
      [/(?:заказчик|замовник)/i],
      [/(?:количество\s+покупок|кількість\s+покупок|оценка\s+продавцов|оцінка\s+продавців|адрес(?:а|а\s+доставки)|оплата|товары|товари)/i]
    );
    const customerPhone = segmentedCustomerPhone ?? extractPhoneNearLabels(root, [
      /^(?:заказчик|замовник)/i,
      /^телефон\s+(?:заказчика|замовника)$/i
    ]);

    if (recipientPhone && customerPhone) {
      if (normalizePhone(recipientPhone) === normalizePhone(customerPhone)) {
        return [{ role: "buyer", label: "Отримувач і замовник", phone: recipientPhone }];
      }
      return [
        { role: "recipient", label: "Отримувач", phone: recipientPhone },
        { role: "customer", label: "Замовник", phone: customerPhone }
      ];
    }
    if (recipientPhone) return [{ role: "recipient", label: "Отримувач", phone: recipientPhone }];
    if (customerPhone) return [{ role: "customer", label: "Замовник", phone: customerPhone }];

    const phones = new Set<string>();
    for (const selector of BUYER_CONTAINERS) {
      for (const container of root.querySelectorAll(selector)) {
        const phone = extractPhoneFromElement(container);
        if (phone) phones.add(phone);
      }
      if (phones.size > 1) return [];
    }
    return phones.size === 1
      ? [{ role: "buyer", label: "Покупець", phone: Array.from(phones)[0] }]
      : [];
}

function normalizePhone(phone: string): string {
  return normalizeUkrainianPhone(phone) ?? phone.replace(/\D/g, "");
}
