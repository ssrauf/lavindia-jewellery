# WhatsApp + UPI order-request flow

## What the customer sees

1. The customer reviews the bag, enters delivery details, and taps **Prepare WhatsApp order**.
2. The server re-prices the current cart and creates a **Pending** order request. This is not a payment or delivery confirmation.
3. The success page shows the itemised lines and total, then offers **Open WhatsApp**. Preparing the receipt does not open another app or clear the bag. The customer should review the prefilled message and press **Send**.
4. If WhatsApp does not open, the page provides **Open WhatsApp** and **Copy order message**. Copy includes the complete customer, Indian delivery address, item quantities, and total so it can be pasted manually.
5. The store replies with availability and payment instructions. The customer pays by UPI only after that reply and shares the payment screenshot. The owner then verifies payment and updates the order status.

The page intentionally says that the request is not confirmed yet. A request is not a confirmed order until the store has checked the details and payment.

## Privacy and storage behavior

- Checkout autosave is kept in the current browser tab's `sessionStorage` only, with a 30-minute TTL. It is not shared with another tab and is discarded when it expires.
- Full WhatsApp text and the full `wa.me` URL are also session-only. The full address is never written to durable local storage.
- Durable local storage contains only safe order summaries: order number, timestamp, total, product codes/names, variants, quantities, and line totals. It never contains the customer name, phone, email, address, WhatsApp message, or WhatsApp URL.
- On first load after an older release, `bj_addr` and `bj_orders` are purged. Legacy order rows are reduced to safe summaries before the old key is removed; malformed or unavailable storage is ignored.
- The success-page fallback uses only a non-PII item/total summary in the site URL. Customer and address data are sent only to the server and the `wa.me` handoff.

## Cart and duplicate-request safeguards

The cart remains in place until the customer explicitly opens WhatsApp or successfully copies the message. Before clearing, the client compares the current cart with the cart used to create the request. If another tab changed the quantity or contents, the changed cart is preserved.

A recent same-cart pending request is reused in the same tab instead of creating another request. This avoids encouraging duplicate pending WhatsApp requests while still allowing a deliberately changed cart to be submitted.

## URL and message limits

The full message is retained for Copy. The `wa.me` URL uses a compact form when necessary and is guaranteed to stay at or below 3,800 characters, including worst-case item quantities. Compact handoff text keeps the order identity, quantities, total, customer, and Indian delivery address; optional tracking, notes, and gift details may be omitted from the URL-only form when required by the limit.

## Coupons

The checkout field accepts a comma-separated list of up to three coupon codes. The pricing endpoint remains authoritative: it validates stacking, dates, eligibility, limits, and the final discount from the live catalogue. Browser-submitted prices are never trusted.

## UPI and social configuration

There is no seeded default UPI ID, QR code, or payee. Existing settings containing known demo placeholders are suppressed on the success page. When a verified UPI ID or QR is configured, it is shown as an optional reference, but the customer is still told to send the WhatsApp request first.

Configured HTTPS social links remain optional and appear on the success page only when present.

## Owner checklist

1. Reply to the pending WhatsApp request with availability and the payment instructions or QR.
2. Confirm the payment has arrived in the UPI app before changing the order to **Paid**.
3. Move the order through **Packed**, **Shipped**, and **Delivered** only as each step occurs.
4. If the customer reports that WhatsApp did not open, ask them to paste the copied message or provide the order number and phone used at checkout.

## Set up the phone once (no paid API)

In **WhatsApp Business → Tools → Greeting message**, enable the greeting, choose recipients and save: “Thank you for contacting Lavindia Jewellery. We’ll confirm availability and the total before sending payment instructions. Please don’t pay yet.” Under **Tools → Away message**, set business hours or a custom schedule and recipients. Example: “We’ve received your request. We’ll reply during shop hours with availability. Your order is not yet confirmed.” These are automatic text acknowledgements, not automatic stock checks or QR dispatches.

On the **phone**, open **Tools → Quick replies → +**. Create the shortcut `upi`, attach the owner-verified QR image and save text such as: “We have confirmed [order ID] for ₹[total]. Please check the payee name before paying and reply here with the payment reference.” In the customer chat type `/`, choose `upi`, replace both placeholders, check the amount and attach the correct QR if it is missing, then press Send. Media quick replies are not supported on WhatsApp Web/Desktop; attach the verified image manually there. Neither the website nor the quick reply can confirm that money arrived.

Before inviting customers, test the QR/payee with the bank or UPI app **without authorising a payment**. Keep the merchant phone and the website’s **Settings → WhatsApp & payments** in sync. No WhatsApp account setting was changed as part of this release.

Official references: [Business app messaging features](https://whatsappbusiness.com/products/business-app-features/) · [How to use quick replies and media](https://faq.whatsapp.com/1791149784551042).
