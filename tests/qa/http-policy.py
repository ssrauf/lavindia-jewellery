#!/usr/bin/env python3
"""Check the ordinary, unmodified GET responses of the local candidate; never follow redirects."""
import argparse
import http.client
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

class Markup(HTMLParser):
    def __init__(self):
        super().__init__(); self.products = []; self.ld = []; self.canonical = ''; self.h1 = False; self.capture = False
    def handle_starttag(self, tag, entries):
        attrs = dict(entries)
        if tag == 'a' and attrs.get('href', '').startswith('/p/'): self.products.append(attrs['href'])
        if tag == 'link' and attrs.get('rel') == 'canonical': self.canonical = attrs.get('href', '')
        if tag == 'h1': self.h1 = True
        if tag == 'script' and attrs.get('type') == 'application/ld+json': self.capture = True
    def handle_endtag(self, tag):
        if tag == 'script': self.capture = False
    def handle_data(self, data):
        if self.capture and data.strip(): self.ld.append(json.loads(data))

def main():
    p = argparse.ArgumentParser(description=__doc__); p.add_argument('--base-url', required=True); p.add_argument('--output', required=True); args = p.parse_args()
    url = urlsplit(args.base_url)
    if url.scheme != 'http' or url.hostname not in ('127.0.0.1','localhost','::1') or url.username or url.password: raise SystemExit('Use the local direct Worker only.')
    root = Path(__file__).resolve().parents[2]; assets = list((root / 'dist/admin/assets').glob('index-*.js')); assert assets, 'Build the private admin bundle first.'
    checks = {}; facts = {}; headers = ['content-security-policy','strict-transport-security','x-content-type-options','referrer-policy','permissions-policy']
    def get(path, expected, private=False, protected=False):
        con = http.client.HTTPConnection(url.hostname, url.port, timeout=12); con.request('GET', path); r=con.getresponse(); data = r.read(); h={k.lower():v for k,v in r.getheaders()}; con.close()
        checks[path+':status'] = r.status == expected
        if protected:
            checks[path+':headers'] = all(h.get(k) for k in headers) and h.get('x-content-type-options') == 'nosniff'
        if private: checks[path+':not_cached'] = 'no-store' in h.get('cache-control','')
        return data.decode('utf-8', errors='replace'), h
    def parse(body):
        doc=Markup(); doc.feed(body); return doc
    shop,_=get('/shop',200,protected=True); listing=parse(shop); checks['seeded_SSR_listing']=bool(listing.products and listing.h1); assert listing.products, 'Expected real shop, not an error shell.'
    pdp=listing.products[0]; home,_=get('/',200,protected=True); product,_=get(pdp,200,protected=True); doc=parse(product)
    checks['product_SSR_and_canonical']=doc.h1 and doc.canonical == 'https://lavindia-jewellery.pages.dev'+pdp
    checks['structured_data']=any('Product' in json.dumps(x) for x in doc.ld) and bool(parse(home).ld)
    checks['signature_visible']='Developed by Syed' in home
    login,lh=get('/admin/',200,private=True,protected=True); checks['public_login_not_workspace']='password' in login.lower() and 'noindex' in lh.get('x-robots-tag','')
    get('/api/admin/products',401,private=True,protected=True); get('/admin/assets/'+assets[0].name,401,private=True,protected=True)
    get('/assets/app.css',200,protected=True); get('/checkout',200,private=True,protected=True); get('/p/no-such-design-qa',404,protected=True); get('/missing-route-qa',404,protected=True)
    robots,_=get('/robots.txt',200); llms,_=get('/llms.txt',200); sitemap,_=get('/sitemap.xml',200); tree=ET.fromstring(sitemap)
    facts['sitemap_urls']=len(tree.findall('{*}url')); facts['sitemap_image_entries']=len(tree.findall('.//{http://www.google.com/schemas/sitemap-image/1.1}image'))
    checks['sitemap_and_crawler_docs']=facts['sitemap_urls']>=151 and facts['sitemap_image_entries']>=151 and 'Sitemap:' in robots and 'Lavindia' in llms
    facts['sample_product_route']=pdp; facts['headers_checked']=headers
    out={'scope':'disposable local Wrangler; direct, no proxy; no sessions','checks':checks,'facts':facts,'failures':[k for k,v in checks.items() if not v]}
    Path(args.output).write_text(json.dumps(out,indent=2)+'\n'); print('HTTP content/headers:',len(checks),'checks;',len(out['failures']),'failures.',*out['failures']); return int(bool(out['failures']))
if __name__=='__main__': raise SystemExit(main())
