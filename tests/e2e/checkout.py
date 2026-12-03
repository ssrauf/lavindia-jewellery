#!/usr/bin/env python3
"""P4/P7 checkout QA fixture for the local Lavindia storefront.

This is deliberately a diagnostic e2e fixture, not a production smoke test:

* It accepts only an HTTP(S) loopback base URL and aborts every external request.
* The postal PIN lookup is fulfilled locally; no postal service request is made.
* No WhatsApp message is sent. The actual generated link is inspected as data;
  the Copy handoff is exercised in the local page with external requests blocked.
* Checkout data is syntactically valid but synthetic. The only persistent app
  mutation is the Pending order created by the local preview D1.
* Evidence contains viewport/check booleans and aggregate values only. It does
  not contain credentials, customer fields, the receipt/message body, or URLs.

Stable selector proposal (aligned with the current source): keep the existing
semantic/data hooks used below as the checkout contract: [data-product],
[data-add-pdp], [data-line], [data-coupon], [data-checkout], [data-place],
[data-co-summary], [data-order-summary], [data-wa-again], and [data-copy-msg].
If the in-progress UI changes labels, preserve those hooks rather than making
this test depend on CSS or generated markup.

Prerequisites:
  1. Apply the local D1 migration and seed (see docs/LOCAL_DATABASE.md).
  2. Build and run Pages dev on loopback, for example:
       npm run build
       npx wrangler pages dev dist --d1 DB=bhavana-db --port 3000
  3. Run this file with a writable evidence directory:
       QA_ARTIFACT_DIR=/tmp/bhavana-qa python3 tests/e2e/checkout.py

The default run covers 360px and 1440px. Use --widths 390,768,1440 (or
--all-widths) when a wider responsive pass is useful.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urljoin, urlparse

from playwright.sync_api import (
    Browser,
    BrowserContext,
    Page,
    TimeoutError as PlaywrightTimeoutError,
    sync_playwright,
)

DEFAULT_BASE_URL = "http://127.0.0.1:3000"
DEFAULT_WIDTHS = (360, 1440)
ALL_WIDTHS = (360, 390, 768, 1440)
HEIGHT = 1100
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}
# Stable, published seed fixture. Its price is above WELCOME10's ₹499 minimum.
PRODUCT_SLUG = "aurelia-solitaire-ring-70501"
EXPECTED_SKU = "JW-70501"
EXPECTED_PRODUCT_NAME = "Aurelia Solitaire Ring"
PRODUCT_PRICE = 1829
EXPECTED_QTY = 1
COUPON = "WELCOME10"
EXPECTED_DISCOUNT = 183  # round(1,829 * 10%)
EXPECTED_SHIPPING = 0  # discounted subtotal remains above the ₹999 free-shipping threshold
EXPECTED_TOTAL = PRODUCT_PRICE - EXPECTED_DISCOUNT + EXPECTED_SHIPPING

# Synthetic valid-format checkout data. Values are used for assertions only and
# are never written to the evidence file.
SYNTHETIC_NAME = "QA Checkout Person"
SYNTHETIC_ADDRESS_1 = "42 QA Lane"
SYNTHETIC_ADDRESS_2 = "Synthetic Park"
SYNTHETIC_LANDMARK = "QA Fixture Gate"
SYNTHETIC_CITY = "Pune"
SYNTHETIC_STATE = "Maharashtra"
SYNTHETIC_PIN = "411001"


def artifact_dir() -> Path:
    raw = (
        os.environ.get("P4_P7_QA_ARTIFACT_DIR")
        or os.environ.get("P4_QA_ARTIFACT_DIR")
        or os.environ.get("QA_ARTIFACT_DIR")
        or os.environ.get("TMPDIR")
    )
    if not raw:
        raise RuntimeError("Set P4_P7_QA_ARTIFACT_DIR, P4_QA_ARTIFACT_DIR, QA_ARTIFACT_DIR, or TMPDIR")
    output = Path(raw).expanduser().resolve()
    output.mkdir(parents=True, exist_ok=True)
    return output


def validate_local_url(raw: str, base: str, *, exact_origin: bool = True) -> str:
    """Allow only loopback HTTP(S), optionally constrained to the test origin."""
    candidate = urlparse(urljoin(base, raw))
    origin = urlparse(base)
    if candidate.scheme not in {"http", "https"}:
        raise RuntimeError(f"non-http target blocked: {candidate.geturl()}")
    if candidate.hostname not in LOOPBACK_HOSTS:
        raise RuntimeError(f"external target blocked: {candidate.geturl()}")
    if candidate.username or candidate.password:
        raise RuntimeError(f"credential-bearing target blocked: {candidate.geturl()}")
    if exact_origin and (
        candidate.scheme != origin.scheme
        or candidate.hostname != origin.hostname
        or candidate.port != origin.port
    ):
        raise RuntimeError(f"target is outside configured local origin: {candidate.geturl()}")
    return candidate.geturl()


def short_path(raw: str) -> str:
    parsed = urlparse(raw)
    return parsed.path or "/"


def synthetic_phone(width: int) -> str:
    """Return a valid, run-unique-looking Indian mobile number for local D1."""
    # Keep the value valid without using a real contact. Width separates the two
    # default orders, while the clock avoids WELCOME10 first-order collisions.
    suffix = (time.time_ns() // 1_000_000 + width) % 100000
    return "98765" + f"{suffix:05d}"


class CheckoutFixture:
    def __init__(self, base_url: str, output: Path, widths: tuple[int, ...], headed: bool = False) -> None:
        self.base_url = base_url.rstrip("/") + "/"
        self.output = output
        self.widths = widths
        self.headed = headed
        self.failures: list[dict[str, Any]] = []
        self.width_results: list[dict[str, Any]] = []
        self.external_request_count = 0
        self.pin_fixture_count = 0
        self.order_request_count = 0
        self.current_width: int | None = None
        self.current_page: Page | None = None

    def fail(self, check: str, details: Any = "assertion failed") -> None:
        self.failures.append(
            {
                "width": self.current_width,
                "check": check,
                "details": str(details)[:280],
                "path": short_path(self.current_page.url) if self.current_page else None,
            }
        )

    def check(self, condition: bool, check: str, details: Any = "") -> bool:
        if not condition:
            self.fail(check, details or "assertion failed")
        return condition

    def navigate(self, page: Page, target: str, label: str) -> bool:
        url = validate_local_url(target, self.base_url)
        try:
            response = page.goto(url, wait_until="domcontentloaded", timeout=15_000)
            self.check(response is not None, f"{label}: response", "no response")
            if response is not None:
                self.check(response.status == 200, f"{label}: HTTP 200", f"got {response.status}")
            page.wait_for_timeout(100)
            return response is not None and response.status == 200
        except Exception as exc:
            self.fail(f"{label}: navigation", repr(exc))
            return False

    def dismiss_popup(self, page: Page) -> None:
        popup = page.locator('dialog[data-popup][open]')
        try:
            if popup.count() and popup.first.is_visible():
                close = popup.first.locator("[data-close]")
                if close.count():
                    close.first.click()
                    page.wait_for_timeout(75)
        except Exception as exc:
            self.fail("promo popup dismissal", repr(exc))

    def route_request(self, route, request) -> None:
        """Allow loopback only; locally fixture the PIN endpoint."""
        parsed = urlparse(request.url)
        if parsed.scheme in {"http", "https"} and parsed.hostname not in LOOPBACK_HOSTS:
            self.external_request_count += 1
            route.abort()
            return
        if (
            parsed.hostname in LOOPBACK_HOSTS
            and parsed.path.startswith("/api/pin/")
            and request.method == "GET"
        ):
            self.pin_fixture_count += 1
            route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(
                    {"city": SYNTHETIC_CITY, "district": SYNTHETIC_CITY, "state": SYNTHETIC_STATE}
                ),
            )
            return
        if parsed.hostname in LOOPBACK_HOSTS and parsed.path == "/api/orders" and request.method == "POST":
            self.order_request_count += 1
        route.continue_()

    def suppress_delayed_promo_popup(self, context: BrowserContext) -> None:
        """Keep the delayed marketing dialog from obscuring checkout controls.

        The fixture already dismisses an open promo dialog after each navigation;
        this init hook covers the app's delayed ``showModal()`` path if a slow
        local run crosses its nine-second display timer.
        """
        context.add_init_script(
            """
            (() => {
              const nativeShowModal = HTMLDialogElement.prototype.showModal;
              HTMLDialogElement.prototype.showModal = function (...args) {
                if (this.matches('dialog[data-popup]')) return;
                return nativeShowModal.apply(this, args);
              };
            })();
            """
        )

    def storage_snapshot(self, page: Page) -> dict[str, str]:
        value = page.evaluate(
            """() => Object.fromEntries(Object.keys(localStorage).map((key) => [key, localStorage.getItem(key) || '']))"""
        )
        return value if isinstance(value, dict) else {}

    def assert_no_pii_storage(self, page: Page, phone: str) -> None:
        snapshot = self.storage_snapshot(page)
        raw = json.dumps(snapshot, ensure_ascii=False)
        # Check only synthetic markers; never emit the raw storage contents.
        forbidden = (
            SYNTHETIC_NAME,
            phone,
            SYNTHETIC_ADDRESS_1,
            SYNTHETIC_ADDRESS_2,
            SYNTHETIC_LANDMARK,
            SYNTHETIC_CITY,
            SYNTHETIC_PIN,
            "@",
        )
        leaked = [marker for marker in forbidden if marker and marker in raw]
        self.check(not leaked, "localStorage contains no checkout PII", "synthetic marker leaked")

    def apply_coupon(self, page: Page, label: str) -> None:
        coupon = page.locator('[data-coupon] input[aria-label="Coupon code"]')
        try:
            coupon.wait_for(state="visible", timeout=5_000)
        except PlaywrightTimeoutError:
            self.fail(f"{label}: coupon input rendered", "cart pricing did not render the coupon control")
            return
        self.check(coupon.count() == 1, f"{label}: coupon input")
        if coupon.count() != 1:
            return
        coupon.fill(COUPON)
        page.locator('[data-coupon] button[type="submit"]').click()
        try:
            page.locator(".coupon-msg.ok").wait_for(state="visible", timeout=5_000)
        except PlaywrightTimeoutError:
            self.fail(f"{label}: valid coupon accepted", "WELCOME10 success message not visible")
        message = page.locator(".coupon-msg.ok").first.text_content() or ""
        self.check(COUPON in message, f"{label}: coupon code in summary")
        self.check("183" in message, f"{label}: coupon discount in summary")

    def fill_checkout(self, page: Page, phone: str, label: str) -> None:
        fields = {
            "#f-name": SYNTHETIC_NAME,
            "#f-phone": phone,
            "#f-pin": SYNTHETIC_PIN,
            "#f-city": SYNTHETIC_CITY,
            "#f-l1": SYNTHETIC_ADDRESS_1,
            "#f-l2": SYNTHETIC_ADDRESS_2,
            "#f-lm": SYNTHETIC_LANDMARK,
        }
        for selector, value in fields.items():
            page.locator(selector).fill(value)
        # The PIN input must exercise the fixture-backed lookup, while city/state
        # are explicitly set to make the posted payload deterministic if the app
        # update changes the lookup's autofill timing.
        page.locator("#f-pin").fill("")
        page.locator("#f-pin").fill(SYNTHETIC_PIN)
        page.locator("#f-city").fill(SYNTHETIC_CITY)
        page.locator("#f-state").select_option(label=SYNTHETIC_STATE)
        self.check(page.locator("#f-state").input_value() == SYNTHETIC_STATE, f"{label}: state selected")
        self.check(page.locator("#f-pin").input_value() == SYNTHETIC_PIN, f"{label}: PIN retained")
        self.check(page.locator("#f-city").input_value() == SYNTHETIC_CITY, f"{label}: city retained")

    def verify_copy_fallback(self, page: Page, label: str, expected_message_markers: tuple[str, ...]) -> bool:
        """Exercise the user-facing copy fallback without recording the message body.

        The preferred implementation writes to the clipboard. During a browser run
        without clipboard permission, an updated UI may expose a text/textarea or a
        status fallback instead. Either is acceptable, but one must be observable.
        """
        button = page.locator("[data-copy-msg]")
        self.check(button.count() == 1, f"{label}: copy order message control")
        if button.count() != 1:
            return False
        try:
            button.click()
            page.wait_for_timeout(100)
        except Exception as exc:
            self.fail(f"{label}: copy fallback click", repr(exc))
            return False

        clipboard_text = ""
        try:
            clipboard_text = page.evaluate(
                """async () => navigator.clipboard ? await navigator.clipboard.readText() : ''"""
            ) or ""
        except Exception:
            clipboard_text = ""
        if clipboard_text:
            self.check(
                all(marker in clipboard_text for marker in expected_message_markers),
                f"{label}: copied order message markers",
                "clipboard content missing expected order markers",
            )
            return True

        # Compatibility with the intended no-clipboard fallback UI. Keep this
        # selector set intentionally broad until the app's stable data hook lands.
        fallback_text = " ".join(
            page.locator(
                '[data-copy-fallback], [data-copy-msg-fallback], textarea[readonly], input[readonly], [role="status"]'
            ).all_text_contents()
        )
        fallback_value = " ".join(
            page.locator('[data-copy-fallback] textarea, [data-copy-fallback] input, textarea[readonly], input[readonly]')
            .evaluate_all("els => els.map(el => el.value || el.textContent || '').join(' ')")
        )
        combined = f"{fallback_text} {fallback_value}"
        copied_word = bool(re.search(r"cop(?:y|ied)|paste", combined, re.I))
        self.check(copied_word, f"{label}: copy fallback feedback", "no clipboard text or fallback feedback")
        return copied_word

    def run_width(self, browser: Browser, width: int) -> None:
        self.current_width = width
        before_failures = len(self.failures)
        phone = synthetic_phone(width)
        context: BrowserContext | None = None
        page: Page | None = None
        result: dict[str, Any] = {
            "width": width,
            "height": HEIGHT,
            "touch": width <= 768,
            "sku": EXPECTED_SKU,
            "qty": EXPECTED_QTY,
            "coupon": COUPON,
            "expected_total": EXPECTED_TOTAL,
        }
        try:
            origin = urlparse(self.base_url)
            context = browser.new_context(
                viewport={"width": width, "height": HEIGHT},
                is_mobile=width <= 768,
                has_touch=width <= 768,
                locale="en-IN",
                service_workers="block",
                permissions=["clipboard-read", "clipboard-write"],
            )
            context.add_init_script(
                f"if (location.pathname === '/p/{PRODUCT_SLUG}') {{ localStorage.clear(); sessionStorage.clear(); }}"
            )
            self.suppress_delayed_promo_popup(context)
            context.route("**/*", self.route_request)
            page = context.new_page()
            page.emulate_media(reduced_motion="reduce")
            self.current_page = page
            page.on("pageerror", lambda exc: self.fail(f"w{width}: page error", exc))

            product_url = validate_local_url(f"/p/{PRODUCT_SLUG}", self.base_url)
            self.navigate(page, product_url, f"w{width} product")
            self.dismiss_popup(page)
            product = page.locator('[data-product]').first
            self.check(product.count() == 1, f"w{width}: product root")
            self.check(product.get_attribute("data-product") is not None, f"w{width}: product data")
            self.check(EXPECTED_SKU in (product.get_attribute("data-product") or ""), f"w{width}: expected SKU")
            self.check(page.locator("h1.pdp-title").inner_text().strip() == EXPECTED_PRODUCT_NAME, f"w{width}: product name")
            self.check(page.locator('[data-add-pdp]').is_enabled(), f"w{width}: product add control enabled")
            variant_label = page.locator("fieldset.variant label").first
            self.check(variant_label.count() == 1, f"w{width}: required product variant")
            if variant_label.count() == 1:
                variant_label.click()
            page.locator('[data-add-pdp]').click()
            page.wait_for_timeout(150)
            self.check(page.locator('[data-cart-count]:not([hidden])').count() > 0, f"w{width}: cart count after add")

            # Product -> cart drawer -> full cart page.
            page.get_by_role("button", name="Shopping bag").first.click()
            page.locator('#cart [data-line]').first.wait_for(state="visible", timeout=5_000)
            line = page.locator('#cart [data-line]').first
            self.check(line.get_attribute("data-line") == EXPECTED_SKU, f"w{width}: cart SKU")
            cart_qty = line.locator(".qty span").inner_text().strip()
            self.check(cart_qty == str(EXPECTED_QTY), f"w{width}: cart quantity", cart_qty)
            page.locator('#cart a[href="/cart"]').click()
            page.wait_for_url(re.compile(r"/cart$"), timeout=5_000)
            page.locator('[data-cart-page]').wait_for(state="visible", timeout=5_000)
            self.apply_coupon(page, f"w{width} cart")
            page.locator('a[href="/checkout"]').filter(has_text="Continue to delivery details").click()
            page.wait_for_url(re.compile(r"/checkout$"), timeout=5_000)

            page.locator('[data-co-summary] .coupon-msg.ok').wait_for(state="visible", timeout=5_000)
            summary = page.locator('[data-co-summary]').inner_text()
            self.check(EXPECTED_SKU in summary, f"w{width}: checkout expected SKU")
            checkout_qty = page.locator('[data-co-summary] [data-line] .qty span').first.inner_text().strip()
            self.check(checkout_qty == str(EXPECTED_QTY), f"w{width}: checkout quantity", checkout_qty)
            self.check("₹1,646" in summary, f"w{width}: checkout total", summary[-300:])
            self.check(page.locator('[data-co-total]').inner_text().strip() == "₹1,646", f"w{width}: submit total")

            self.fill_checkout(page, phone, f"w{width} checkout")
            pre_handoff = self.storage_snapshot(page)
            pre_cart = json.loads(pre_handoff.get("bj_cart", "[]") or "[]")
            self.check(len(pre_cart) == 1, f"w{width}: cart retained before handoff")
            self.check(pre_cart[0].get("code") == EXPECTED_SKU, f"w{width}: pre-handoff SKU")
            self.check(pre_cart[0].get("qty") == EXPECTED_QTY, f"w{width}: pre-handoff quantity")

            page.locator('[data-place]').click()
            # The route guard/timer fixture prevents external navigation; this is
            # the local success handoff generated by the actual /api/orders route.
            page.locator('[data-success]').wait_for(state="visible", timeout=15_000)
            success = page.locator('[data-success]')
            order_no = success.get_attribute("data-success") or ""
            self.check(bool(re.fullmatch(r"LJ-\d{6}-\d{4}", order_no)), f"w{width}: order ID format")
            self.check(page.locator('[data-order-summary]').is_visible(), f"w{width}: pending success summary")
            success_summary = page.locator('[data-order-summary]').inner_text()
            self.check(EXPECTED_PRODUCT_NAME in success_summary, f"w{width}: success product")
            self.check("× 1" in success_summary, f"w{width}: success quantity")
            self.check("₹1,646" in success_summary, f"w{width}: success total")

            # Confirm the local D1 status is Pending without exposing the response
            # body in evidence. This is a same-origin diagnostic request only.
            track = page.evaluate(
                """async ({orderNo, phone}) => {
                    const r = await fetch('/api/orders/track', {
                      method: 'POST', headers: {'content-type': 'application/json'},
                      body: JSON.stringify({order_no: orderNo, phone})
                    });
                    return {ok: r.ok, body: await r.json()};
                }""",
                {"orderNo": order_no, "phone": phone},
            )
            self.check(bool(track.get("ok")), f"w{width}: local pending track response")
            self.check(track.get("body", {}).get("status") == "Pending", f"w{width}: pending status")

            wa_href = page.locator('[data-wa-again]').get_attribute("href") or ""
            parsed_wa = urlparse(wa_href)
            self.check(parsed_wa.scheme == "https" and parsed_wa.hostname == "wa.me", f"w{width}: WhatsApp host")
            self.check(bool(re.fullmatch(r"/\d+", parsed_wa.path)), f"w{width}: WhatsApp number path")
            self.check("text=" in parsed_wa.query and "%" in parsed_wa.query, f"w{width}: encoded WhatsApp query")
            message = parse_qs(parsed_wa.query).get("text", [""])[0]
            message_markers = (
                EXPECTED_SKU,
                "Qty: 1",
                SYNTHETIC_ADDRESS_1,
                SYNTHETIC_ADDRESS_2,
                f"{SYNTHETIC_CITY}, {SYNTHETIC_STATE}",
                SYNTHETIC_PIN,
                "Total payable: ₹1,646",
            )
            # Current message format is `Qty: 1 ×`; accept the compact format's
            # `SKU × 1` too, while still requiring the SKU and address fields.
            self.check(EXPECTED_SKU in message, f"w{width}: WhatsApp SKU encoding")
            self.check("× 1" in message, f"w{width}: WhatsApp quantity encoding")
            for marker in message_markers[2:]:
                self.check(marker in message, f"w{width}: WhatsApp {marker} encoding")

            pre_handoff_action_cart = json.loads(
                (self.storage_snapshot(page).get("bj_cart", "[]") or "[]")
            )
            cart_persists_before_handoff = (
                len(pre_handoff_action_cart) == 1
                and pre_handoff_action_cart[0].get("code") == EXPECTED_SKU
                and pre_handoff_action_cart[0].get("qty") == EXPECTED_QTY
            )
            self.check(cart_persists_before_handoff, f"w{width}: cart persists before copy/open")
            copied = self.verify_copy_fallback(page, f"w{width}", (EXPECTED_SKU, "Total payable"))
            post_cart = json.loads((self.storage_snapshot(page).get("bj_cart", "[]") or "[]"))
            cart_clear_after_handoff = not post_cart
            self.check(cart_clear_after_handoff, f"w{width}: cart clears after copy/open")

            result.update(
                {
                    "order_id_format": bool(re.fullmatch(r"LJ-\d{6}-\d{4}", order_no)),
                    "pending_status": track.get("body", {}).get("status") == "Pending",
                    "summary_verified": EXPECTED_PRODUCT_NAME in success_summary and "₹1,646" in success_summary,
                    "whatsapp_encoding_verified": all(
                        marker in message
                        for marker in (
                            EXPECTED_SKU,
                            "× 1",
                            SYNTHETIC_ADDRESS_1,
                            SYNTHETIC_ADDRESS_2,
                            f"{SYNTHETIC_CITY}, {SYNTHETIC_STATE}",
                            SYNTHETIC_PIN,
                            "Total payable: ₹1,646",
                        )
                    ),
                    "cart_persists_before_handoff": cart_persists_before_handoff,
                    "copy_fallback_verified": copied,
                    "cart_clear_after_handoff": cart_clear_after_handoff,
                }
            )
            self.assert_no_pii_storage(page, phone)
            # Do not persist the raw href/message/order body. Only aggregate facts.
            result["local_storage_pii_free"] = not any(
                marker in json.dumps(self.storage_snapshot(page), ensure_ascii=False)
                for marker in (SYNTHETIC_NAME, phone, SYNTHETIC_ADDRESS_1, SYNTHETIC_ADDRESS_2, SYNTHETIC_PIN)
            )
        except Exception as exc:
            self.fail(f"w{width}: fixture run", "{}\n{}".format(repr(exc), traceback.format_exc(limit=2)))
        finally:
            if context is not None:
                context.close()
            result["failure_count"] = len(self.failures) - before_failures
            self.width_results.append(result)
            self.current_page = None
            self.current_width = None

    def run(self) -> int:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=not self.headed)
            try:
                for width in self.widths:
                    self.run_width(browser, width)
            finally:
                browser.close()
        evidence = {
            "schema": "lavindia.p4-p7.checkout.v1",
            "started_at": datetime.now(timezone.utc).isoformat(),
            "base_origin_is_loopback": True,
            "widths": self.width_results,
            "external_requests_blocked": self.external_request_count,
            "pin_fixture_responses": self.pin_fixture_count,
            "local_order_requests": self.order_request_count,
            "failure_count": len(self.failures),
            "failures": self.failures,
        }
        output = self.output / "p4-p7-checkout-results.json"
        output.write_text(json.dumps(evidence, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        print(json.dumps({"result": str(output), "failure_count": len(self.failures), "widths": list(self.widths)}))
        return 1 if self.failures else 0


def parse_widths(raw: str) -> tuple[int, ...]:
    values: list[int] = []
    for item in raw.split(","):
        item = item.strip()
        if not item:
            continue
        try:
            value = int(item)
        except ValueError as exc:
            raise argparse.ArgumentTypeError(f"invalid viewport width: {item}") from exc
        if value < 240 or value > 3000:
            raise argparse.ArgumentTypeError(f"viewport width out of range: {value}")
        values.append(value)
    if not values:
        raise argparse.ArgumentTypeError("provide at least one viewport width")
    return tuple(dict.fromkeys(values))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--base-url",
        default=os.environ.get("P4_P7_BASE_URL") or os.environ.get("P4_BASE_URL") or DEFAULT_BASE_URL,
        help="loopback Pages-dev origin (default: %(default)s)",
    )
    parser.add_argument(
        "--widths",
        type=parse_widths,
        default=DEFAULT_WIDTHS,
        help="comma-separated viewport widths (default: 360,1440)",
    )
    parser.add_argument("--all-widths", action="store_true", help="run 360, 390, 768, and 1440px")
    parser.add_argument("--headed", action="store_true", help="run headed Chromium when a display is available")
    args = parser.parse_args()
    try:
        base = validate_local_url(args.base_url, args.base_url)
        if urlparse(base).hostname not in LOOPBACK_HOSTS:
            raise RuntimeError("--base-url must resolve to loopback only")
        widths = ALL_WIDTHS if args.all_widths else tuple(args.widths)
        return CheckoutFixture(base, artifact_dir(), widths, headed=args.headed).run()
    except Exception as exc:
        print(f"P4/P7 checkout fixture could not start: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
