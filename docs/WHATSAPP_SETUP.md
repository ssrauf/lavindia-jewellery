# WhatsApp + UPI order flow

**Order number:** +91 85208 73829 (stored as `918520873829` in Admin → Settings → WhatsApp & payments).

## What the customer sees
1. They tap **Place order on WhatsApp** at checkout.
2. The site saves the order (ID `LJ-YYMMDD-XXXX`) and opens WhatsApp with this message already typed:

```
Hello Lavindia Jewellery! I'd like to place an order.
Order ID: LJ-261128-4821

1. Kundan Jhumka Earrings (JW-48213) × 1 — ₹1,299
2. Pearl Layered Necklace (JW-77120) · Length: 18in × 1 — ₹2,499

Subtotal: ₹3,798
Coupon WELCOME10: −₹380
Shipping: FREE
Total payable: ₹3,418

Name: Ananya Rao
Phone: 9876543210
Address: Flat 12, Lake View Apts, Road No 3, Banjara Hills, Hyderabad, Telangana – 500034 (Home)
Gift wrap: Yes

Please share the UPI QR to complete payment.
```

3. If WhatsApp doesn't open (for example on a desktop without WhatsApp), the success page has **Open WhatsApp** and **Copy order message** buttons.

## What the owner does
1. Reply with the UPI QR (save the QR in Admin → Settings so it also shows on the order page) or with the UPI ID.
2. The customer pays and sends a screenshot.
3. Check that the money has arrived in the UPI app. In **Admin → Orders**, set the order to **Paid**.
4. Pack it, ship it, and send the tracking link. Update the status to Packed → Shipped → Delivered.

## Suggested quick replies (save them in WhatsApp Business → Quick replies)
- `/pay` — "Thank you for your order {ID}! Please pay ₹{amount} using the UPI QR below and share the screenshot here. 💗"
- `/paid` — "Payment received, thank you! Your order {ID} is confirmed and will be packed within 24 hours."
- `/shipped` — "Your Lavindia order {ID} has been shipped! Track it here: {link}"

## Why prices can't be tampered with
The server ignores any prices sent by the browser. It re-prices every item from the database, checks stock, and validates the coupon
(dates, minimum cart, usage limit, first-order by phone) before saving. The WhatsApp message always matches the saved order.
