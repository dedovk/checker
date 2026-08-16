import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

import {
  cleanCandidate,
  extractPhoneBetweenLabels,
  extractPhoneFromElement,
  extractPhoneNearLabels,
  looksLikeOrderDetailUrl
} from "../src/content/marketplace-adapter";
import { extractRozetkaContacts } from "../src/content/rozetka-adapter";

describe("phone extraction", () => {
  it("extracts a tel link", () => {
    const dom = new JSDOM('<section><a href="tel:+380971234567">+380 97 123 45 67</a></section>');
    expect(extractPhoneFromElement(dom.window.document)).toBe("380971234567");
  });

  it("extracts a phone next to a Ukrainian label", () => {
    const dom = new JSDOM('<div><span>Телефон</span><strong>(097) 123-45-67</strong></div>');
    expect(extractPhoneFromElement(dom.window.document)).toBe("380971234567");
  });

  it("extracts a phone stored in a readonly input value", () => {
    const dom = new JSDOM(`
      <section class="customer-details">
        <label for="recipient-contact">Телефон отримувача</label>
        <input id="recipient-contact" type="text" value="+38 (097) 123-45-67" readonly>
      </section>
    `);
    expect(extractPhoneFromElement(dom.window.document)).toBe("380971234567");
  });

  it("extracts a phone from marketplace component attributes", () => {
    const dom = new JSDOM(`
      <div data-qaid="customer_phone" aria-label="Телефон: 050 111 22 33"></div>
    `);
    expect(extractPhoneFromElement(dom.window.document)).toBe("380501112233");
  });

  it("extracts the only phone from a non-semantic order details container", () => {
    const dom = new JSDOM(`
      <main><div>Контактні дані</div><div>066 765 43 21</div></main>
    `);
    expect(extractPhoneFromElement(dom.window.document)).toBe("380667654321");
  });

  it("rejects an unrelated value", () => {
    expect(cleanCandidate("Замовлення 12345")).toBeNull();
  });

  it("does not guess when a page contains multiple customers", () => {
    const dom = new JSDOM(`
      <main>
        <a href="tel:+380971234567">Перший</a>
        <a href="tel:+380501112233">Другий</a>
      </main>
    `);
    expect(extractPhoneFromElement(dom.window.document)).toBeNull();
  });

  it("prefers the recipient phone when an expanded order has two contacts", () => {
    const dom = new JSDOM(`
      <section class="expanded-order">
        <div class="contact-row">
          <span>Получатель</span>
          <strong>Марина</strong>
          <span>+380 68 111 22 33</span>
        </div>
        <div class="contact-row">
          <span>Заказчик</span>
          <strong>Наталия</strong>
          <span>+380 99 444 55 66</span>
        </div>
      </section>
    `);
    expect(
      extractPhoneNearLabels(dom.window.document, [/^(?:получатель|отримувач)$/i])
    ).toBe("380681112233");
  });

  it("finds a recipient phone when Rozetka renders label and value in one row", () => {
    const dom = new JSDOM(`
      <div class="buyer-panel">
        <div>О покупателе</div>
        <div class="contact-row">Получатель Марина +380 68 111 22 33</div>
        <div class="contact-row">Заказчик Наталия +380 99 444 55 66</div>
      </div>
    `);
    expect(
      extractPhoneNearLabels(dom.window.document, [/^(?:получатель|отримувач)/i])
    ).toBe("380681112233");
  });

  it("extracts the recipient from flattened Rozetka order text", () => {
    const dom = new JSDOM(`
      <main>
        <div>Получатель Марина +380 68 111 22 33 Заказчик Наталия +380 99 444 55 66</div>
      </main>
    `);
    expect(
      extractPhoneBetweenLabels(
        dom.window.document,
        [/(?:получатель|отримувач)/i],
        [/(?:заказчик|замовник)/i]
      )
    ).toBe("380681112233");
  });

  it("returns both Rozetka recipient and customer when their phones differ", () => {
    const dom = new JSDOM(`
      <main>
        <section class="buyer-panel">
          <div class="contact-row">Получатель Марина +380 68 840 50 58</div>
          <div class="contact-row">Заказчик Наталия +380 99 000 72 33</div>
          <div>Количество покупок: 1</div>
        </section>
      </main>
    `);

    expect(extractRozetkaContacts(dom.window.document)).toEqual([
      { role: "recipient", label: "Отримувач", phone: "380688405058" },
      { role: "customer", label: "Замовник", phone: "380990007233" }
    ]);
  });

  it("checks a shared Rozetka phone only once", () => {
    const dom = new JSDOM(`
      <main>
        <div>Получатель Марина +380 68 840 50 58</div>
        <div>Заказчик Марина +380 68 840 50 58</div>
        <div>Количество покупок: 1</div>
      </main>
    `);

    expect(extractRozetkaContacts(dom.window.document)).toEqual([
      { role: "buyer", label: "Отримувач і замовник", phone: "380688405058" }
    ]);
  });

  it("finds the Prom delivery recipient phone before unrelated page contacts", () => {
    const dom = new JSDOM(`
      <main>
        <aside>Підтримка: 050 999 88 77</aside>
        <div class="delivery-row">
          <span>Телефон получателя</span>
          <span>+380 97 123 45 67</span>
        </div>
      </main>
    `);
    expect(
      extractPhoneNearLabels(dom.window.document, [
        /^телефон\s+(?:получателя|отримувача)$/i
      ])
    ).toBe("380971234567");
  });
});

describe("order URL detection", () => {
  it("recognizes common detail URLs", () => {
    expect(looksLikeOrderDetailUrl(new URL("https://example.test/orders/12345"))).toBe(true);
    expect(looksLikeOrderDetailUrl(new URL("https://example.test/order/edit/12345"))).toBe(true);
  });

  it("does not treat an order list as a detail page", () => {
    expect(looksLikeOrderDetailUrl(new URL("https://example.test/orders"))).toBe(false);
  });
});
