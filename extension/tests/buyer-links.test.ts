import { describe, expect, it } from "vitest";

import { buildBuyerLinks } from "../src/overlay/presentation";

describe("buyer profile links", () => {
  it("builds service-specific links without storing the raw phone in a response", () => {
    const links = buildBuyerLinks("+380 99 564 86 47");

    expect(links.blackbox).toBe("https://blackbox.net.ua/0995648647");
    expect(links.blackpost).toBe("https://blackpost.com.ua/check?phone=380995648647");
    expect(links.rozetka).toBe(
      "https://seller.rozetka.com.ua/main/green-api/rating?userPhone=380995648647"
    );
  });
});
