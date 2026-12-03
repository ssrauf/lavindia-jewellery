#!/usr/bin/env python3
"""P3 storefront baseline fixture.

This test is intentionally limited to a loopback P1 app. It uses an ordinary
Chromium browser UA because the application rejects obvious automation UAs;
it never impersonates a verified crawler and never follows external targets.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import traceback
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse

from playwright.sync_api import Browser, BrowserContext, Page, Playwright, TimeoutError as PlaywrightTimeoutError, sync_playwright

DEFAULT_BASE_URL = "http://127.0.0.1:3000"
# Ordinary Chromium, not HeadlessChrome/Playwright and not a verified crawler.
ORDINARY_CHROMIUM_UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
WIDTHS = (360, 390, 768, 1440)
HEIGHT = 1100
AUTOMATION_UA_RE = re.compile(
    r"(?:headlesschrome|puppeteer|playwright|selenium|phantomjs|crawler|bot|spider)", re.I
)
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}


def artifact_dir() -> Path:
    # P3_QA_ARTIFACT_DIR/QA_ARTIFACT_DIR are explicit overrides; TMPDIR is the
    # environment-provided temporary directory used by CI/sandbox runners.
    raw = (
        os.environ.get("P3_QA_ARTIFACT_DIR")
        or os.environ.get("QA_ARTIFACT_DIR")
        or os.environ.get("TMPDIR")
    )
    if not raw:
        raise RuntimeError("Set P3_QA_ARTIFACT_DIR, QA_ARTIFACT_DIR, or TMPDIR")
    out = Path(raw).expanduser().resolve()
    out.mkdir(parents=True, exist_ok=True)
    return out


def validate_local_url(raw: str, base: str, *, exact_origin: bool = True) -> str:
    """Allow only http(s) loopback URLs under the configured local origin."""
    candidate = urlparse(urljoin(base, raw))
    origin = urlparse(base)
    if candidate.scheme not in {"http", "https"}:
        raise RuntimeError(f"non-http target blocked: {candidate.geturl()}")
    if candidate.hostname not in LOOPBACK_HOSTS:
        raise RuntimeError(f"external target blocked: {candidate.geturl()}")
    if candidate.username or candidate.password:
        raise RuntimeError(f"credential-bearing target blocked: {candidate.geturl()}")
    if exact_origin and (candidate.hostname != origin.hostname or candidate.port != origin.port or candidate.scheme != origin.scheme):
        raise RuntimeError(f"target is outside configured local origin: {candidate.geturl()}")
    return candidate.geturl()


def short_url(raw: str) -> str:
    parsed = urlparse(raw)
    return parsed.path + (f"?{parsed.query}" if parsed.query else "")


class Fixture:
    def __init__(self, base_url: str, out_dir: Path, headed: bool = False, user_agent: str = ORDINARY_CHROMIUM_UA) -> None:
        self.base_url = base_url.rstrip("/") + "/"
        self.out_dir = out_dir
        self.headed = headed
        self.user_agent = user_agent
        self.failures: list[dict[str, Any]] = []
        self.blocked_external: list[str] = []
        self.width_results: list[dict[str, Any]] = []
        self.current_width: int | None = None
        self.current_page: Page | None = None

    def fail(self, check: str, details: Any) -> None:
        self.failures.append(
            {
                "width": self.current_width,
                "check": check,
                "details": str(details),
                "url": short_url(self.current_page.url) if self.current_page else None,
            }
        )

    def check(self, condition: bool, check: str, details: Any = "") -> bool:
        if not condition:
            self.fail(check, details or "assertion failed")
        return condition

    def navigate(self, page: Page, target: str, label: str):
        url = validate_local_url(target, self.base_url)
        try:
            response = page.goto(url, wait_until="domcontentloaded", timeout=15_000)
            # Do not wait for network idle: the storefront has animations and
            # third-party links, and the fixture only needs the DOM to settle.
            page.wait_for_timeout(250)
            self.check(response is not None, f"{label}: response", "no response")
            if response is not None:
                self.check(response.status == 200, f"{label}: HTTP 200", f"got {response.status}")
            return response
        except Exception as exc:  # record, do not suppress a navigation failure
            self.fail(f"{label}: navigation", repr(exc))
            return None

    def metadata_checks(self, page: Page, label: str, expected_path: str) -> None:
        try:
            title = page.title()
            description = page.locator('meta[name="description"]').get_attribute("content") or ""
            canonical = page.locator('link[rel="canonical"]').get_attribute("href") or ""
            og_title = page.locator('meta[property="og:title"]').get_attribute("content") or ""
            ld_text = page.locator('script[type="application/ld+json"]').first.text_content() or ""
            canonical_url = validate_local_url(canonical, self.base_url, exact_origin=False)
            canonical_path = urlparse(canonical_url).path
            self.check(bool(title.strip()), f"{label}: title", "empty document title")
            self.check(bool(description.strip()), f"{label}: meta description", "empty description")
            self.check(bool(og_title.strip()), f"{label}: OpenGraph title", "empty og:title")
            self.check(canonical_path == expected_path, f"{label}: canonical public route", f"expected {expected_path}, got {canonical_path}")
            try:
                parsed_ld = json.loads(ld_text)
                self.check(isinstance(parsed_ld, (dict, list)), f"{label}: JSON-LD", "JSON-LD is not an object/list")
            except json.JSONDecodeError as exc:
                self.fail(f"{label}: JSON-LD", f"invalid JSON: {exc}")
        except Exception as exc:
            self.fail(f"{label}: metadata", repr(exc))

    def no_horizontal_overflow(self, page: Page, label: str) -> None:
        try:
            metrics = page.evaluate(
                """() => ({
                    innerWidth: window.innerWidth,
                    documentWidth: document.documentElement.scrollWidth,
                    bodyWidth: document.body.scrollWidth
                })"""
            )
            widest = max(metrics["documentWidth"], metrics["bodyWidth"])
            self.check(widest <= metrics["innerWidth"] + 1, f"{label}: no horizontal overflow", metrics)
        except Exception as exc:
            self.fail(f"{label}: overflow measurement", repr(exc))

    def overlay_focus(self, page: Page, selector: str, label: str) -> None:
        try:
            open_state = page.locator(selector).get_attribute("aria-hidden") == "false"
            active_inside = page.locator(selector).evaluate(
                "(el) => el.contains(document.activeElement)"
            )
            self.check(open_state, f"{label}: overlay open", "aria-hidden was not false")
            self.check(active_inside, f"{label}: focus remains in overlay", "activeElement was outside overlay")
            self.no_horizontal_overflow(page, f"{label}: overlay")
        except Exception as exc:
            self.fail(f"{label}: overlay focus", repr(exc))

    def open_and_close_search(self, page: Page, label: str) -> None:
        try:
            self.dismiss_popup(page)
            opener = page.get_by_role("button", name="Search").first
            self.check(opener.is_visible(), f"{label}: search control visible")
            opener.click()
            page.wait_for_timeout(100)
            self.overlay_focus(page, "#search", f"{label}: search overlay")
            page.get_by_role("button", name="Close search").click()
            page.wait_for_timeout(100)
            self.check(page.locator("#search").get_attribute("aria-hidden") == "true", f"{label}: search closes")
        except Exception as exc:
            self.fail(f"{label}: search overlay interaction", repr(exc))

    def dismiss_popup(self, page: Page) -> None:
        """Close the app's optional public promo dialog before another interaction."""
        popup = page.locator('dialog[data-popup][open]')
        if popup.count() and popup.first.is_visible():
            close = popup.first.locator('[data-close]')
            if close.count():
                close.click()
                page.wait_for_timeout(100)

    def shop_filter_and_pagination(self, page: Page, width: int) -> None:
        label = f"w{width} shop"
        self.navigate(page, "/shop", label)
        try:
            self.dismiss_popup(page)
            self.check(page.locator("h1").inner_text().strip() == "All jewellery", f"{label}: heading")
            initial_cards = page.locator(".shop-layout .card").count()
            self.check(initial_cards > 0, f"{label}: product cards", f"count={initial_cards}")
            filter_opener = page.locator('[data-open-sheet="filters"]')
            if filter_opener.is_visible():
                filter_opener.click()
                page.wait_for_timeout(100)
                self.overlay_focus(page, "#filters", f"{label}: filter sheet")
                self.check(page.locator("#filters [data-close]").is_visible(), f"{label}: filter close control")

            # Use the actual filter form, not an API shortcut. Desktop auto-submits
            # on radio change; touch layouts submit through the visible button.
            # The radio inputs are visually hidden behind their labels; click the
            # user-facing option rather than forcing a hidden input interaction.
            page.locator('[data-filters] label.f-opt', has_text="Price: low to high").click()
            page.wait_for_timeout(450)
            if "sort=price_asc" not in page.url:
                submit = page.locator('[data-filters] button[type="submit"]')
                if submit.is_visible():
                    submit.click()
                    page.wait_for_load_state("domcontentloaded", timeout=10_000)
                    page.wait_for_timeout(250)
            self.check("sort=price_asc" in page.url, f"{label}: filter route", page.url)
            self.check(page.locator(".shop-layout .card").count() > 0, f"{label}: filtered cards")
            self.no_horizontal_overflow(page, f"{label}: filtered")

            # Return to the public shop route and exercise the progressive load-more
            # control (pagination fallback is checked if the client control is absent).
            self.navigate(page, "/shop", f"{label}: reset")
            before = page.locator(".shop-layout .card").count()
            more = page.locator('[data-load-more]')
            if more.count() > 0 and more.first.is_visible():
                more.first.click()
                page.wait_for_timeout(700)
                after = page.locator(".shop-layout .card").count()
                self.check(after > before, f"{label}: pagination/load more", f"before={before}, after={after}")
                self.check("page=2" in page.url, f"{label}: pagination URL", page.url)
            else:
                response = self.navigate(page, "/shop?page=2", f"{label}: page 2 fallback")
                self.check(response is not None and page.locator(".shop-layout .card").count() > 0, f"{label}: page 2 results")
        except Exception as exc:
            self.fail(f"{label}: filter/pagination interaction", repr(exc))

    def product_and_bag(self, page: Page, width: int) -> None:
        label = f"w{width} product"
        self.navigate(page, "/shop", f"{label}: source shop")
        try:
            self.dismiss_popup(page)
            first = page.locator(".card").first
            self.check(first.count() == 1, f"{label}: first product card")
            if first.count() != 1:
                return
            title_link = first.locator("a.card-title")
            media_link = first.locator("a.card-media")
            product_href = (
                title_link.get_attribute("href") if title_link.count() else media_link.get_attribute("href")
            )
            self.check(bool(product_href and product_href.startswith("/p/")), f"{label}: first product public href", product_href)
            if not product_href:
                return
            self.navigate(page, product_href, label)
            product_path = urlparse(urljoin(self.base_url, product_href)).path
            self.metadata_checks(page, label, product_path)
            self.check(page.locator("h1.pdp-title").count() == 1, f"{label}: product heading")
            self.check(page.locator('[data-gallery]').count() == 1, f"{label}: gallery present")
            gallery_images = page.locator('[data-gallery] [data-g-main] img').count()
            self.check(gallery_images >= 2, f"{label}: gallery images", f"count={gallery_images}")
            self.no_horizontal_overflow(page, f"{label}: initial")

            # Touch layouts open the actual lightbox on image tap; fine-pointer
            # desktop exposes thumbnail navigation and hover zoom.
            if width <= 768:
                self.dismiss_popup(page)
                img = page.locator('[data-gallery] [data-g-main] img').first
                box = img.bounding_box()
                self.check(box is not None, f"{label}: touch gallery image box")
                if box is None:
                    return
                img.click(position={"x": box["width"] / 2, "y": box["height"] / 2})
                page.wait_for_timeout(100)
                self.check(page.locator('.lightbox[role="dialog"]').count() == 1, f"{label}: touch lightbox opens")
                if page.locator('.lightbox[role="dialog"]').count():
                    self.no_horizontal_overflow(page, f"{label}: image lightbox")
                    page.get_by_role("button", name="Close").last.click()
                    page.wait_for_timeout(100)
                    self.check(page.locator('.lightbox[role="dialog"]').count() == 0, f"{label}: lightbox closes")
                # Native horizontal gallery movement is the touch interaction;
                # the scroll listener must update the active dot/thumb state.
                moved = page.locator('[data-gallery] [data-g-main]').evaluate(
                    """(el) => { const before = el.scrollLeft; el.scrollLeft = el.clientWidth; el.dispatchEvent(new Event('scroll')); return {before, after: el.scrollLeft, width: el.clientWidth}; }"""
                )
                self.check(moved["after"] > moved["before"], f"{label}: touch gallery scroll", moved)
            else:
                thumbs = page.locator('[data-gallery] [data-thumb]')
                self.check(thumbs.count() >= 2, f"{label}: desktop thumbnails")
                if thumbs.count() >= 2:
                    thumbs.nth(1).click()
                    page.wait_for_timeout(250)
                    scroll_left = page.locator('[data-gallery] [data-g-main]').evaluate("el => el.scrollLeft")
                    self.check(scroll_left > 0, f"{label}: thumbnail navigation", f"scrollLeft={scroll_left}")

            # Add to bag from the actual product form when possible. If the first
            # product is sold out, use the first in-stock card but keep the first
            # product route/gallery checks above intact.
            self.dismiss_popup(page)
            add = page.locator('[data-add-pdp]')
            if add.count() and add.is_enabled():
                for radio in page.locator('fieldset.variant input[type="radio"]').all():
                    if not radio.is_checked():
                        radio.check()
                add.click()
            else:
                self.navigate(page, "/shop", f"{label}: find in-stock card")
                add_card = page.locator('[data-product]:has([data-add])').first
                self.check(add_card.count() == 1, f"{label}: in-stock card for bag")
                if add_card.count() == 1:
                    add_card.locator('[data-add]').click()

            page.wait_for_timeout(200)
            bag_count = page.locator('[data-cart-count]:not([hidden])').count()
            self.check(bag_count > 0, f"{label}: bag count after add")
            bag = page.get_by_role("button", name="Shopping bag").first
            bag.click()
            page.wait_for_timeout(120)
            self.overlay_focus(page, "#cart", f"{label}: bag drawer")
            self.check(page.locator("#cart [data-line]").count() > 0, f"{label}: bag line item")
            page.get_by_role("button", name="Close bag").click()
            page.wait_for_timeout(100)
            self.check(page.locator("#cart").get_attribute("aria-hidden") == "true", f"{label}: bag closes")
        except Exception as exc:
            self.fail(f"{label}: product/gallery/bag interaction", repr(exc))

    def run_width(self, browser: Browser, width: int) -> None:
        self.current_width = width
        width_failures_before = len(self.failures)
        mobile_touch = width <= 768
        context: BrowserContext | None = None
        page: Page | None = None
        try:
            context = browser.new_context(
                viewport={"width": width, "height": HEIGHT},
                is_mobile=mobile_touch,
                has_touch=mobile_touch,
                locale="en-IN",
                service_workers="block",
                user_agent=self.user_agent,
            )
            context.add_init_script("""localStorage.clear(); sessionStorage.clear();""")
            def guard_route(route, request):
                parsed = urlparse(request.url)
                if parsed.scheme in {"http", "https"} and parsed.hostname not in LOOPBACK_HOSTS:
                    self.blocked_external.append(request.url)
                    route.abort()
                    return
                route.continue_()
            context.route("**/*", guard_route)
            page = context.new_page()
            page.emulate_media(reduced_motion="reduce")
            self.current_page = page
            page.on("pageerror", lambda exc: self.fail(f"w{width}: page error", exc))
            self.navigate(page, "/", f"w{width} home")
            self.check(page.locator("h1").count() >= 1, f"w{width} home: heading")
            self.metadata_checks(page, f"w{width} home", "/")
            self.no_horizontal_overflow(page, f"w{width} home")
            self.open_and_close_search(page, f"w{width} home")
            self.shop_filter_and_pagination(page, width)
            self.product_and_bag(page, width)
            # One public, non-PII screenshot per viewport: product/gallery or the
            # last public page if a prior navigation failed.
            shot = self.out_dir / f"p3-storefront-{width}.png"
            try:
                page.screenshot(path=str(shot), full_page=True, animations="disabled")
                self.check(shot.exists() and shot.stat().st_size > 0, f"w{width}: screenshot", shot)
            except Exception as exc:
                self.fail(f"w{width}: screenshot", repr(exc))
        except Exception as exc:
            self.fail(f"w{width}: fixture setup/run", "{}\n{}".format(repr(exc), traceback.format_exc(limit=2)))
        finally:
            if context is not None:
                context.close()
            self.width_results.append(
                {
                    "width": width,
                    "height": HEIGHT,
                    "touch": mobile_touch,
                    "fine_pointer": not mobile_touch,
                    "failures": len(self.failures) - width_failures_before,
                }
            )
            self.current_page = None
            self.current_width = None

    def run(self) -> int:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=not self.headed)
            try:
                for width in WIDTHS:
                    self.run_width(browser, width)
            finally:
                browser.close()
        result = {
            "schema": "lavindia.p3.storefront.v1",
            "started_at": datetime.now(timezone.utc).isoformat(),
            "base_url": self.base_url.rstrip("/"),
            "browser_ua": ORDINARY_CHROMIUM_UA,
            "service_workers": "block",
            "external_targets": "blocked",
            "blocked_external_requests": sorted(set(self.blocked_external)),
            "widths": self.width_results,
            "failure_count": len(self.failures),
            "failures": self.failures,
        }
        output = self.out_dir / "p3-storefront-results.json"
        output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        print(json.dumps({"result": str(output), "failure_count": len(self.failures), "widths": self.width_results}, ensure_ascii=False))
        return 1 if self.failures else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default=os.environ.get("P3_BASE_URL", DEFAULT_BASE_URL))
    parser.add_argument("--headed", action="store_true", help="run headed Chromium when a display is available")
    args = parser.parse_args()
    try:
        base = validate_local_url(args.base_url, args.base_url)
        parsed = urlparse(base)
        override_ua = os.environ.get("P3_QA_USER_AGENT", "")
        if override_ua and AUTOMATION_UA_RE.search(override_ua):
            raise RuntimeError("P3_QA_USER_AGENT must not impersonate a crawler or automation client")
        if parsed.hostname not in LOOPBACK_HOSTS:
            raise RuntimeError("--base-url must resolve to loopback only")
        out = artifact_dir()
        user_agent = override_ua or ORDINARY_CHROMIUM_UA
        return Fixture(base, out, headed=args.headed, user_agent=user_agent).run()
    except Exception as exc:
        print(f"P3 fixture could not start: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
