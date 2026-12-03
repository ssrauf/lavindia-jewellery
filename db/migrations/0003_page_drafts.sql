-- Private merchant drafts are never selected by public page or sitemap routes.
CREATE TABLE IF NOT EXISTS page_drafts (
  slug TEXT PRIMARY KEY REFERENCES pages(slug) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body_html TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  actor TEXT NOT NULL
);
