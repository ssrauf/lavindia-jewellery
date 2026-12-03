#!/usr/bin/env python3
"""P5/P7 merchant-admin QA fixture for the local Lavindia app.

This is a diagnostic end-to-end fixture for the local Wrangler Pages-dev origin.
It deliberately uses the real merchant GUI for login and mutations, and only
uses same-origin browser requests for read-back/last-resort cleanup. It never
connects to a remote host, never deletes demo data, and never writes credentials
to logs, evidence, screenshots, or source control.

Default local command:
    QA_ARTIFACT_DIR=/home/ubuntu/lavindia-research/evidence/p5 \
      python3 tests/e2e/merchant.py --base-url http://127.0.0.1:3101

The synthetic admin password is read from LJ_QA_ADMIN_PASS or the file at
/tmp/lj-qa-admin-pass by default. Override either location with --credential-env
or --credential-file. The value is kept in memory only.
"""
from __future__ import annotations

import argparse
import base64
import csv
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse

from playwright.sync_api import (
    Browser,
    BrowserContext,
    Page,
    TimeoutError as PlaywrightTimeoutError,
    sync_playwright,
)

DEFAULT_BASE_URL = "http://127.0.0.1:3101"
DEFAULT_EMAIL = "qa@example.invalid"
DEFAULT_CREDENTIAL_FILE = "/tmp/lj-qa-admin-pass"
DEFAULT_CREDENTIAL_ENV = "LJ_QA_ADMIN_PASS"
DEFAULT_EVIDENCE_DIR = "/home/ubuntu/lavindia-research/evidence/p5"
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}

# A small synthetic image is enough for the local media endpoint and does not
# contain a person, brand asset, or private information.
SYNTHETIC_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAwAAAAFCAIAAAD+GJp4AAAAFUlEQVR4nGP8eOc1AyHARFAF/RUBAPXzAsI6SwJ1AAAAAElFTkSuQmCC"
)


class MerchantFixture:
    def __init__(self, base_url: str, output: Path, email: str, password: str, headed: bool = False) -> None:
        self.base_url = base_url.rstrip("/") + "/"
        self.output = output
        self.email = email
        self.password = password
        self.headed = headed
        self.failures: list[dict[str, Any]] = []
        self.external_request_count = 0
        self.page_errors = 0
        self.admin_page: Page | None = None
        self.admin_context: BrowserContext | None = None
        self.public_context: BrowserContext | None = None
        self.browser: Browser | None = None
        self.created_product_code = ""
        self.created_product_name = ""
        self.created_product_id: int | None = None
        self.import_product_code = ""
        self.import_product_name = ""
        self.created_banner_title = ""
        self.banner_id: int | None = None
        self.category_name = ""
        self.started_at = datetime.now(timezone.utc).isoformat()
        self.workflow_results: dict[str, bool] = {
            "gui_login": False,
            "create_publish_product": False,
            "unauthenticated_ssr": False,
            "csv_dry_run_confirm_export": False,
            "banner_preview_publish_consumer": False,
            "product_edit_delete": False,
        }

    def fail(self, check: str, details: str = "assertion failed") -> None:
        # Details are intentionally static/sanitized. Do not store exception
        # strings, page bodies, request URLs, credentials, or form values.
        self.failures.append({"check": check, "details": details[:240]})

    def check(self, condition: bool, check: str, details: str = "assertion failed") -> bool:
        if not condition:
            self.fail(check, details)
        return condition

    def safe_context(self, *, mobile: bool = False) -> BrowserContext:
        if self.browser is None:
            raise RuntimeError("browser is not initialized")
        context = self.browser.new_context(
            viewport={"width": 1440 if not mobile else 390, "height": 1100},
            is_mobile=mobile,
            has_touch=mobile,
            locale="en-IN",
            service_workers="block",
        )
        context.add_init_script("localStorage.clear(); sessionStorage.clear();")

        def guard_route(route, request) -> None:
            parsed = urlparse(request.url)
            if parsed.scheme in {"http", "https"} and parsed.hostname not in LOOPBACK_HOSTS:
                self.external_request_count += 1
                route.abort()
                return
            route.continue_()

        context.route("**/*", guard_route)
        return context

    def navigate(self, page: Page, target: str, label: str, timeout: int = 15_000) -> bool:
        url = validate_local_url(target, self.base_url)
        try:
            response = page.goto(url, wait_until="domcontentloaded", timeout=timeout)
            ok = response is not None and response.status < 400
            self.check(ok, f"{label}: local response", "navigation failed")
            page.wait_for_timeout(150)
            return ok
        except Exception:
            self.fail(f"{label}: navigation", "navigation raised an exception")
            return False

    def wait_text(self, page: Page, text: str, label: str, timeout: int = 10_000) -> bool:
        try:
            page.get_by_text(text, exact=True).first.wait_for(state="visible", timeout=timeout)
            return True
        except PlaywrightTimeoutError:
            self.fail(label, "expected text was not visible")
            return False

    def login(self) -> bool:
        page = self.admin_page
        if page is None:
            self.fail("merchant login", "admin page unavailable")
            return False
        if not self.navigate(page, "/admin/", "admin login page"):
            return False
        try:
            page.get_by_label("Email address").fill(self.email)
            page.get_by_label("Password").fill(self.password)
            page.get_by_role("button", name="Sign in").click()
            page.get_by_role("heading", name=re.compile(r"Good morning", re.I)).wait_for(
                state="visible", timeout=15_000
            )
            # Verify that the GUI login established the server session and that
            # the app can perform the CSRF-protected first read.
            self.check(page.url.endswith("/admin/") or "/admin" in page.url, "merchant login route")
            return True
        except Exception:
            self.fail("merchant GUI login", "login controls or successful dashboard missing")
            return False

    def choose_category(self, page: Page) -> bool:
        try:
            # The baseline MUI Select exposes the visible selected value as a
            # combobox but does not associate the InputLabel in the accessible
            # tree. It is the first combobox on the Basics tab; later controls
            # are Occasion and Colour.
            combo = page.get_by_role("combobox").first
            combo.click()
            options = page.get_by_role("option")
            count = options.count()
            self.check(count > 0, "product category options", "no category options returned")
            if count == 0:
                return False
            self.category_name = options.first.inner_text().strip()
            options.first.click()
            return bool(self.category_name)
        except Exception:
            self.fail("product category selection", "category selector unavailable")
            return False

    def create_and_publish_product(self, page: Page) -> bool:
        stamp = str(time.time_ns())[-8:]
        self.created_product_name = f"QA Merchant Ring {stamp}"
        if not self.navigate(page, "/admin/products/new", "new product page"):
            return False
        try:
            page.get_by_label("Product name").fill(self.created_product_name)
            if not self.choose_category(page):
                return False
            page.get_by_label("Description").fill("Synthetic QA product for the merchant GUI flow.")
            page.get_by_role("tab", name="Pricing & stock").click()
            page.get_by_label("Selling price (₹)").fill("1299")
            page.get_by_label("MRP (₹)").fill("1599")
            page.get_by_label("Stock").fill("7")
            page.get_by_role("tab", name="Status").click()
            # As with Category, the baseline MUI Select does not expose the
            # InputLabel as the combobox accessible name. Status is the only
            # combobox on the Status tab, so use the visible role directly.
            status = page.get_by_role("combobox").first
            status.click()
            page.get_by_role("option", name="Published", exact=True).click()
            page.get_by_role("button", name="Save product").first.click()
            page.wait_for_url(re.compile(r"/admin/products/\d+/edit$"), timeout=15_000)
            page.get_by_text("Product saved", exact=True).wait_for(state="visible", timeout=5_000)
            match = re.search(r"/admin/products/(\d+)/edit$", page.url)
            self.created_product_id = int(match.group(1)) if match else None
            # The generated code is shown in the edit-page subtitle, but read it
            # from the same-origin admin response so selectors remain independent
            # of typography changes.
            product = page.evaluate(
                """async (id) => { const r = await fetch('/api/admin/products/' + id); return r.ok ? await r.json() : null; }""",
                self.created_product_id,
            )
            if isinstance(product, dict):
                self.created_product_code = str(product.get("code") or "")
            self.check(bool(self.created_product_code), "published product code generated")
            self.check(bool(self.created_product_id), "published product id generated")
            return bool(self.created_product_code and self.created_product_id)
        except Exception:
            self.fail("create/publish product in GUI", "product editor did not complete")
            return False

    def verify_public_ssr(self, browser: Browser) -> bool:
        if not self.created_product_code:
            return False
        if self.admin_context is None:
            self.fail("unauthenticated SSR", "admin context unavailable")
            return False
        # Obtain the slug in memory from the already authenticated page, then use
        # a separate context with no cookies for the real unauthenticated GET.
        try:
            product = self.admin_page.evaluate(
                """async (code) => { const r = await fetch('/api/admin/products?q=' + encodeURIComponent(code)); return r.ok ? await r.json() : null; }""",
                self.created_product_code,
            )
            items = product.get("items", []) if isinstance(product, dict) else []
            slug = str(items[0].get("slug") or "") if items else ""
            self.check(bool(slug), "published product slug available")
            if not slug:
                return False
            public = self.public_context or self.safe_context()
            self.public_context = public
            public_page = public.new_page()
            response = public_page.goto(validate_local_url(f"/p/{slug}", self.base_url), wait_until="domcontentloaded", timeout=10_000)
            self.check(response is not None and response.status == 200, "unauthenticated product SSR HTTP 200", "non-200 SSR response")
            try:
                public_page.locator("h1.pdp-title").wait_for(state="visible", timeout=5_000)
                heading = public_page.locator("h1.pdp-title").inner_text().strip()
            except PlaywrightTimeoutError:
                heading = ""
            self.check(heading == self.created_product_name, "unauthenticated product SSR name", "published product was not rendered")
            self.check((time.time() - self._ssr_started) < 10, "unauthenticated product SSR within seconds", "SSR exceeded 10 seconds")
            # Clip to the product panel, avoiding storefront footer/contact data.
            shot = self.output / "p5-product-ssr.png"
            panel = public_page.locator(".pdp").bounding_box()
            if panel:
                public_page.screenshot(path=str(shot), clip=panel, animations="disabled")
            else:
                public_page.screenshot(path=str(shot), full_page=False, animations="disabled")
            self.check(shot.exists() and shot.stat().st_size > 0, "clean product screenshot", "screenshot not written")
            public_page.close()
            return bool(heading == self.created_product_name)
        except Exception:
            self.fail("unauthenticated product SSR", "public product read failed")
            return False

    def edit_and_delete_created_product(self, page: Page) -> bool:
        if not self.created_product_id:
            return False
        edited = f"{self.created_product_name} Edited"
        stage = "start"
        try:
            stage = "open edit"
            self.navigate(page, f"/admin/products/{self.created_product_id}/edit", "product edit page")
            name = page.get_by_label("Product name")
            name.wait_for(state="visible", timeout=8_000)
            # The editor fetches the product after the route becomes visible.
            # Do not type until that authoritative value has arrived, otherwise
            # the late GET can overwrite a real user edit with the old name.
            deadline = time.time() + 8
            while name.input_value() != self.created_product_name and time.time() < deadline:
                page.wait_for_timeout(100)
            self.check(name.input_value() == self.created_product_name, "edit form loaded original product", "product editor did not finish loading before edit")
            if name.input_value() != self.created_product_name:
                return False
            name.fill(edited)
            self.check(name.input_value() == edited, "edit form accepts changed name", "the GUI did not retain the edited name")
            if name.input_value() != edited:
                return False
            stage = "save edit"
            page.get_by_role("button", name="Save product").first.click()
            page.get_by_text("Product saved", exact=True).wait_for(state="visible", timeout=5_000)
            saved = page.evaluate(
                """async (id) => { const r = await fetch('/api/admin/products/' + id); return r.ok ? await r.json() : null; }""",
                self.created_product_id,
            )
            self.check(isinstance(saved, dict) and saved.get("name") == edited, "edited product persisted", "save confirmation did not persist the edited name")
            if not isinstance(saved, dict) or saved.get("name") != edited:
                return False
            admin_shot = self.output / "p5-admin-product-edit.png"
            page.screenshot(path=str(admin_shot), full_page=False, animations="disabled")
            self.check(admin_shot.exists() and admin_shot.stat().st_size > 0, "clean admin product screenshot", "screenshot not written")
            self.created_product_name = edited
            stage = "find edited row"
            self.navigate(page, "/admin/products", "products list for delete")
            search = page.get_by_placeholder("Search by name or code")
            # Search by the generated code, not the edited label: the code is
            # unique and the responsive table renders the product name in more
            # than one DOM branch. The row itself must still show the edited
            # name before the GUI delete action is allowed to proceed.
            search.fill(self.created_product_code)
            page.wait_for_timeout(500)
            page.get_by_role("button", name="Refresh", exact=True).click()
            row = page.get_by_role("row").filter(has_text=self.created_product_code).first
            try:
                row.wait_for(state="visible", timeout=8_000)
            except PlaywrightTimeoutError:
                # A full route reload is still the merchant GUI list, and is a
                # safe fallback when the first React query was issued during a
                # transition from the editor.
                page.reload(wait_until="domcontentloaded", timeout=10_000)
                search = page.get_by_placeholder("Search by name or code")
                search.fill(self.created_product_code)
                page.wait_for_timeout(500)
                page.get_by_role("button", name="Refresh", exact=True).click()
                row = page.get_by_role("row").filter(has_text=self.created_product_code).first
                row.wait_for(state="visible", timeout=8_000)
            self.check(row.count() == 1, "edited product row visible")
            self.check(row.get_by_text(edited, exact=True).count() == 1, "edited product name visible in row", "the unique product row did not show the saved edit")
            stage = "select edited row"
            row.get_by_role("checkbox").click()
            page.once("dialog", lambda dialog: dialog.accept())
            stage = "delete selected row"
            page.get_by_role("button", name=re.compile(r"Delete selected", re.I)).click()
            # The integrated list removes the row from the React tree, so a
            # short poll is more reliable than waiting for a hidden element that
            # no longer exists.
            deadline = time.time() + 8
            while page.get_by_role("row").filter(has_text=self.created_product_code).count() and time.time() < deadline:
                page.wait_for_timeout(150)
            self.check(page.get_by_role("row").filter(has_text=self.created_product_code).count() == 0, "deleted product row absent", "the selected product remains in the merchant list")
            if page.get_by_role("row").filter(has_text=self.created_product_code).count() != 0:
                return False
            # The GUI mutation above is not complete evidence by itself. Confirm
            # that the exact deleted product is absent from both public product
            # lookup and public search, with no admin cookies or extra identity
            # headers in this separate loopback context.
            stage = "verify public deletion"
            public = self.public_context or self.safe_context()
            self.public_context = public
            public_page = public.new_page()
            public_page.goto(validate_local_url("/shop", self.base_url), wait_until="domcontentloaded", timeout=10_000)
            public_result = public_page.evaluate(
                """async ({origin, code, name}) => {
                  const direct = await fetch(origin + '/api/products/' + encodeURIComponent(code));
                  const directBody = await direct.json().catch(() => null);
                  const search = await fetch(origin + '/api/search?q=' + encodeURIComponent(name));
                  const searchBody = search.ok ? await search.json().catch(() => ({})) : {};
                  return {
                    directStatus: direct.status,
                    directProduct: directBody && directBody.product ? directBody.product : null,
                    searchStatus: search.status,
                    searchHasExact: (searchBody.items || []).some((item) => item && item.name === name && item.code === code),
                  };
                }""",
                {"origin": self.base_url.rstrip("/"), "code": self.created_product_code, "name": edited},
            )
            public_page.close()
            self.check(public_result.get("directStatus") == 404, "public product lookup after delete", "deleted product still has a public lookup")
            self.check(public_result.get("directProduct") is None, "public product body after delete", "deleted product returned from public lookup")
            self.check(public_result.get("searchStatus") == 200, "public product search after delete", "public search read failed")
            self.check(public_result.get("searchHasExact") is False, "public search omits deleted product", "deleted product remains in public search")
            return (
                public_result.get("directStatus") == 404
                and public_result.get("directProduct") is None
                and public_result.get("searchStatus") == 200
                and public_result.get("searchHasExact") is False
            )
        except Exception:
            self.fail("product edit/delete workflow", f"edit/delete stopped at {stage}")
            return False

    def import_export(self, page: Page) -> bool:
        if not self.category_name:
            self.fail("CSV import category", "category unavailable")
            return False
        stamp = str(time.time_ns())[-8:]
        self.import_product_name = f"QA Import Pendant {stamp}"
        if not self.navigate(page, "/admin/import-export", "import/export page"):
            return False
        csv_bytes = (
            "code,name,category,price,mrp,stock\n"
            f",{self.import_product_name},{self.category_name},899,1099,4\n"
        ).encode("utf-8")
        try:
            upload = page.locator('input[type="file"]').first
            upload.set_input_files({"name": "qa-merchant-import.csv", "mimeType": "text/csv", "buffer": csv_bytes})
            page.get_by_text(re.compile(r"^Dry-run preview \(\d+ valid rows\)$")).wait_for(state="visible", timeout=15_000)
            self.check(page.get_by_text(self.import_product_name, exact=True).count() == 1, "CSV dry-run preview row")
            self.wait_text(page, "Dry-run passed for all 1 rows. Review and confirm.", "CSV dry-run result", timeout=5_000)
            before_commit = page.evaluate(
                """async (name) => {
                  const r = await fetch('/api/admin/products?q=' + encodeURIComponent(name) + '&limit=100&page=1');
                  const body = r.ok ? await r.json() : {};
                  return (body.items || []).filter((item) => item && item.name === name).length;
                }""",
                self.import_product_name,
            )
            self.check(before_commit == 0, "CSV dry-run does not write", "dry-run created a product before confirmation")
            if before_commit != 0:
                return False
            # The preview is intentionally checked before confirmation; this is
            # the key no-write boundary of the merchant import workflow.
            page.get_by_role("button", name="Confirm complete import", exact=True).click()
            self.wait_text(page, "Import committed: 1 created, 0 updated.", "CSV import confirmation", timeout=8_000)
            self.check(page.get_by_text(self.import_product_name, exact=True).count() == 1, "CSV confirm retains new row")
            imported = page.evaluate(
                """async (name) => {
                  const r = await fetch('/api/admin/products?q=' + encodeURIComponent(name) + '&limit=100&page=1');
                  const body = r.ok ? await r.json() : {};
                  return (body.items || []).find((item) => item && item.name === name) || null;
                }""",
                self.import_product_name,
            )
            self.import_product_code = str(imported.get("code") or "") if isinstance(imported, dict) else ""
            self.check(bool(re.fullmatch(r"JW-\d{5}", self.import_product_code)), "CSV confirm generates product code", "created import row did not receive a valid product code")
            if not re.fullmatch(r"JW-\d{5}", self.import_product_code):
                return False

            with page.expect_download(timeout=10_000) as download_info:
                page.get_by_role("button", name="Export", exact=True).click()
            download = download_info.value
            self.check(download.suggested_filename.startswith("lavindia-products"), "CSV export filename")
            downloaded_path = download.path()
            self.check(bool(downloaded_path and Path(downloaded_path).stat().st_size > 0), "CSV export has content", "export download was empty")
            # Keep the exported file out of evidence: it is not needed for the
            # human guide and may include unrelated seeded catalogue rows.
            return True
        except Exception:
            self.fail("CSV dry-run/confirm/export workflow", "import or export control did not complete")
            return False

    def publish_banner_and_verify_consumer(self, page: Page) -> bool:
        stamp = str(time.time_ns())[-8:]
        self.created_banner_title = f"QA Banner Preview {stamp}"
        if not self.navigate(page, "/admin/banners", "banners page"):
            return False
        try:
            # MUI's current integrated form exposes these as named textboxes;
            # use the first matching control because label lookup can also match
            # the visual preview's typography in some builds.
            page.get_by_role("textbox", name="Title").first.fill(self.created_banner_title)
            page.get_by_role("textbox", name="Subtitle").first.fill("Synthetic banner for local merchant QA")
            page.get_by_role("textbox", name="CTA label").first.fill("Shop QA")
            page.get_by_role("textbox", name="Link").first.fill("/shop")
            # Crop controls precede the Published switch; it is the last
            # checkbox in the integrated hero form.
            page.locator('input[type="checkbox"]').last.check()
            file_inputs = page.locator('input[type="file"]')
            self.check(file_inputs.count() >= 2, "hero banner image inputs")
            if file_inputs.count() >= 2:
                file_inputs.nth(0).set_input_files({"name": "qa-banner.png", "mimeType": "image/png", "buffer": SYNTHETIC_PNG})
                file_inputs.nth(1).set_input_files({"name": "qa-banner-mobile.png", "mimeType": "image/png", "buffer": SYNTHETIC_PNG})
                page.get_by_role("button", name="Replace image").first.wait_for(state="visible", timeout=15_000)

            # The integrated P5 page renders the desktop/mobile safe-zone preview
            # continuously, before publish confirmation. Older baseline builds
            # exposed neither this region nor a preview button.
            preview_buttons = page.get_by_role("button", name=re.compile(r"preview", re.I))
            if preview_buttons.count() > 0 and preview_buttons.first.is_visible():
                preview_buttons.first.click()
                self.check(
                    page.get_by_text(self.created_banner_title, exact=True).count() > 0,
                    "banner preview shows synthetic title",
                    "preview title missing",
                )
            else:
                self.wait_text(page, "Safe-zone preview", "banner safe-zone preview", timeout=5_000)
                self.check(
                    page.get_by_text(self.created_banner_title, exact=True).count() > 0,
                    "banner safe-zone preview shows synthetic title",
                    "preview title missing",
                )
            admin_shot = self.output / "p5-admin-banner-preview.png"
            page.screenshot(path=str(admin_shot), full_page=False, animations="disabled")
            self.check(admin_shot.exists() and admin_shot.stat().st_size > 0, "clean admin banner screenshot", "screenshot not written")

            save_button = page.get_by_role("button", name=re.compile(r"Save banner|Save changes", re.I)).last
            save_button.click()
            if page.get_by_role("dialog", name="Publish this banner?").count() and page.get_by_role("dialog", name="Publish this banner?").is_visible():
                page.get_by_role("dialog", name="Publish this banner?").get_by_role("button", name="Publish", exact=True).click()
            page.get_by_text("Banner published.", exact=True).wait_for(state="visible", timeout=10_000)
            saved = page.get_by_text(self.created_banner_title, exact=True)
            self.check(saved.count() > 0, "published banner appears in merchant list")

            # Read the created banner id in memory for cleanup; this is a same-
            # origin authenticated read, not a remote or production request.
            banners = page.evaluate("""async () => { const r = await fetch('/api/admin/banners'); return r.ok ? await r.json() : []; }""")
            if isinstance(banners, list):
                for item in banners:
                    if isinstance(item, dict) and item.get("title") == self.created_banner_title:
                        self.banner_id = int(item.get("id")) if item.get("id") is not None else None
                        break
            self.check(bool(self.banner_id), "published banner id generated")

            public = self.public_context or self.safe_context()
            self.public_context = public
            home = public.new_page()
            self.navigate(home, "/", "consumer banner page")
            # The public SSR projection is invalidated by the admin write, but
            # allow one bounded reload for a just-published banner to cross the
            # local worker's isolate boundary.
            try:
                home.get_by_text(self.created_banner_title, exact=True).wait_for(state="visible", timeout=5_000)
            except PlaywrightTimeoutError:
                home.reload(wait_until="domcontentloaded", timeout=10_000)
                try:
                    home.get_by_text(self.created_banner_title, exact=True).wait_for(state="visible", timeout=5_000)
                except PlaywrightTimeoutError:
                    pass
            self.check(home.get_by_text(self.created_banner_title, exact=True).count() > 0, "consumer sees published banner")
            hero = home.locator("[data-hero]")
            shot = self.output / "p5-banner-consumer.png"
            box = hero.bounding_box() if hero.count() else None
            if box:
                home.screenshot(path=str(shot), clip=box, animations="disabled")
            else:
                home.screenshot(path=str(shot), full_page=False, animations="disabled")
            self.check(shot.exists() and shot.stat().st_size > 0, "clean banner screenshot", "screenshot not written")
            home.close()
            return True
        except Exception:
            self.fail("banner preview/publish/consumer workflow", "banner workflow did not complete")
            return False

    def cleanup_own_rows(self) -> None:
        """Delete only exact synthetic rows through same-origin authenticated APIs.

        This runs after the GUI workflow as a safety net for partial failures. It
        never calls the demo-delete endpoint and never uses a remote database.
        """
        page = self.admin_page
        if page is None:
            return
        try:
            page.evaluate(
                """async ({productCodes, productNames, bannerTitle}) => {
                  const me = await fetch('/api/admin/me');
                  if (!me.ok) return;
                  const auth = await me.json();
                  const headers = {'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrf};
                  const targets = [...productCodes, ...productNames].filter(Boolean);
                  const deleted = new Set();
                  for (const target of targets) {
                    const productsResponse = await fetch('/api/admin/products?q=' + encodeURIComponent(target) + '&limit=100&page=1');
                    const products = productsResponse.ok ? await productsResponse.json() : {};
                    for (const p of (products.items || [])) {
                      if (!deleted.has(p.id) && (productCodes.includes(p.code) || productNames.includes(p.name))) {
                        deleted.add(p.id);
                        await fetch('/api/admin/products/' + p.id, {method: 'DELETE', headers});
                      }
                    }
                  }
                  const banners = await (await fetch('/api/admin/banners')).json();
                  for (const b of (banners || [])) {
                    if (b.title === bannerTitle) {
                      await fetch('/api/admin/banners/' + b.id, {method: 'DELETE', headers});
                    }
                  }
                }""",
                {
                    "productCodes": [x for x in [self.created_product_code, self.import_product_code] if x],
                    "productNames": [x for x in [self.created_product_name, self.import_product_name] if x],
                    "bannerTitle": self.created_banner_title,
                },
            )
        except Exception:
            self.fail("own-row cleanup", "authenticated cleanup request failed")

    def run(self) -> int:
        if self.browser is None:
            raise RuntimeError("browser is not initialized")
        self.admin_context = self.safe_context()
        self.admin_page = self.admin_context.new_page()
        self.admin_page.on("pageerror", lambda _error: setattr(self, "page_errors", self.page_errors + 1))
        try:
            if self.login():
                self.workflow_results["gui_login"] = True
                self.workflow_results["create_publish_product"] = self.create_and_publish_product(self.admin_page)
                if self.workflow_results["create_publish_product"]:
                    self._ssr_started = time.time()
                    self.workflow_results["unauthenticated_ssr"] = self.verify_public_ssr(self.browser)
                    self.workflow_results["product_edit_delete"] = self.edit_and_delete_created_product(self.admin_page)
                self.workflow_results["csv_dry_run_confirm_export"] = self.import_export(self.admin_page)
                self.workflow_results["banner_preview_publish_consumer"] = self.publish_banner_and_verify_consumer(self.admin_page)
        finally:
            self.cleanup_own_rows()
            if self.public_context is not None:
                self.public_context.close()
            if self.admin_context is not None:
                self.admin_context.close()
        evidence = {
            "schema": "lavindia.p5-p7.merchant.v1",
            "started_at": self.started_at,
            "base_origin_is_loopback": urlparse(self.base_url).hostname in LOOPBACK_HOSTS,
            "base_port": urlparse(self.base_url).port,
            "external_requests_blocked": self.external_request_count,
            "browser_page_errors": self.page_errors,
            "credential_values_recorded": False,
            "credential_paths_recorded": False,
            "synthetic_workflows": self.workflow_results,
            # Keep owner-manual admin captures separate from unauthenticated
            # consumer captures so neither group can be mistaken for the other.
            "admin_screenshots": [
                str(self.output / "p5-admin-product-edit.png"),
                str(self.output / "p5-admin-banner-preview.png"),
            ],
            "public_screenshots": [
                str(self.output / "p5-product-ssr.png"),
                str(self.output / "p5-banner-consumer.png"),
            ],
            "screenshots": [
                str(self.output / "p5-product-ssr.png"),
                str(self.output / "p5-banner-consumer.png"),
            ],
            "failure_count": len(self.failures),
            "failures": self.failures,
        }
        result_path = self.output / "p5-p7-merchant-results.json"
        result_path.write_text(json.dumps(evidence, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        print(json.dumps({"result": str(result_path), "failure_count": len(self.failures), "external_requests_blocked": self.external_request_count}))
        return 1 if self.failures or self.external_request_count else 0


def validate_local_url(raw: str, base: str, *, exact_origin: bool = True) -> str:
    candidate = urlparse(urljoin(base, raw))
    origin = urlparse(base)
    if candidate.scheme not in {"http", "https"}:
        raise RuntimeError("non-http target blocked")
    if candidate.hostname not in LOOPBACK_HOSTS:
        raise RuntimeError("external target blocked")
    if candidate.username or candidate.password:
        raise RuntimeError("credential-bearing target blocked")
    if exact_origin and (
        candidate.scheme != origin.scheme
        or candidate.hostname != origin.hostname
        or candidate.port != origin.port
    ):
        raise RuntimeError("target is outside configured local origin")
    return candidate.geturl()


def evidence_dir(raw: str | None) -> Path:
    selected = raw or os.environ.get("P5_P7_QA_ARTIFACT_DIR") or os.environ.get("QA_ARTIFACT_DIR") or DEFAULT_EVIDENCE_DIR
    out = Path(selected).expanduser().resolve()
    out.mkdir(parents=True, exist_ok=True)
    return out


def read_password(path: str, env_name: str) -> str:
    """Read the synthetic QA secret without ever printing or persisting it."""
    value = os.environ.get(env_name, "") if env_name else ""
    if not value and path:
        value = Path(path).expanduser().read_text(encoding="utf-8").splitlines()[0].strip()
    if not value:
        raise RuntimeError("no QA credential supplied; use --credential-env or --credential-file")
    if "\n" in value or "\r" in value:
        raise RuntimeError("QA credential must be one line")
    return value


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default=os.environ.get("P5_P7_BASE_URL", DEFAULT_BASE_URL))
    parser.add_argument("--email", default=os.environ.get("P5_P7_QA_EMAIL", DEFAULT_EMAIL))
    parser.add_argument("--credential-file", default=os.environ.get("P5_P7_QA_CREDENTIAL_FILE", DEFAULT_CREDENTIAL_FILE))
    parser.add_argument("--credential-env", default=os.environ.get("P5_P7_QA_CREDENTIAL_ENV", DEFAULT_CREDENTIAL_ENV))
    parser.add_argument("--evidence-dir", default=None, help="synthetic evidence directory")
    parser.add_argument("--headed", action="store_true", help="run headed Chromium when a display is available")
    args = parser.parse_args()
    try:
        base = validate_local_url(args.base_url, args.base_url)
        parsed = urlparse(base)
        if parsed.hostname not in LOOPBACK_HOSTS:
            raise RuntimeError("--base-url must resolve to loopback only")
        password = read_password(args.credential_file, args.credential_env)
        output = evidence_dir(args.evidence_dir)
        fixture = MerchantFixture(base, output, args.email, password, headed=args.headed)
        with sync_playwright() as playwright:
            fixture.browser = playwright.chromium.launch(headless=not args.headed)
            try:
                return fixture.run()
            finally:
                fixture.browser.close()
    except Exception as exc:
        # Do not interpolate exception text: a misconfigured file path or tool
        # exception must not accidentally expose a secret or user-provided value.
        print(f"P5/P7 merchant fixture could not start: {type(exc).__name__}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
