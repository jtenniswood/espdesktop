#!/usr/bin/env python3
"""Check the published HTML contract, or collect a read-only live SEO baseline."""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
import plistlib
import re
from urllib.parse import unquote, urljoin, urlsplit
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://espdesktop.com/'
PREVIOUS_BASE = 'https://jtenniswood.github.io/espdesktop/'


def normalized(value):
    return ' '.join(value.replace('\u200b', '').split())


class Page(HTMLParser):
    def __init__(self, html, *, heading_faq=False):
        super().__init__(convert_charrefs=True)
        self.title = ''
        self.meta = {}
        self.canonicals = []
        self.described_by = []
        self.markdown_alternates = []
        self.h1 = []
        self.ids = set()
        self.links = []
        self.images = []
        self.schemas = []
        self.faq = []
        self.heading_faq = heading_faq
        self.faq_details_depth = 0
        self.in_main = False
        self.capture = None
        self.schema = None
        self.question = None
        self.answer = []
        self.question_heading = False
        self.feed(html)

    def finish_answer(self):
        if self.question is not None:
            self.faq.append((normalized(self.question), normalized(''.join(self.answer))))
        self.question = None
        self.answer = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('id'):
            self.ids.add(attrs['id'])
        if tag == 'a' and attrs.get('href'):
            self.links.append(attrs['href'])
        if tag == 'img':
            self.images.append(attrs)
        if tag == 'meta':
            self.meta[attrs.get('name', attrs.get('property', attrs.get('http-equiv', '')))] = attrs.get('content', '')
        if tag == 'link':
            if attrs.get('rel') == 'canonical':
                self.canonicals.append(attrs.get('href'))
            if attrs.get('rel') == 'describedby':
                self.described_by.append(attrs.get('href'))
            if attrs.get('rel') == 'alternate' and attrs.get('type') == 'text/markdown':
                self.markdown_alternates.append(attrs.get('href'))
        if tag == 'main':
            self.in_main = True
        if self.in_main and tag in ('p', 'li', 'br'):
            self.answer.append(' ')
        if tag == 'title':
            self.capture = 'title'
        if tag == 'h1':
            self.h1.append('')
            self.capture = 'h1'
        if tag == 'script' and attrs.get('type') == 'application/ld+json':
            self.schema = ''
        if self.in_main and tag == 'details':
            if self.faq_details_depth or 'data-faq-question' in attrs:
                self.faq_details_depth += 1
        if self.faq_details_depth == 1 and tag == 'summary' and self.question is None:
            self.question = ''
            self.question_heading = True
        if self.in_main and self.heading_faq and not self.faq_details_depth and tag in ('h2', 'h3'):
            self.finish_answer()
            if tag == 'h3':
                self.question = ''
                self.question_heading = True

    def handle_endtag(self, tag):
        if tag == self.capture:
            self.capture = None
        if tag == 'h3' or (tag == 'summary' and self.faq_details_depth == 1):
            self.question_heading = False
        if tag == 'details' and self.faq_details_depth:
            self.faq_details_depth -= 1
            if not self.faq_details_depth:
                self.finish_answer()
        if tag == 'main':
            self.finish_answer()
            self.in_main = False
        if tag == 'script' and self.schema is not None:
            schema = json.loads(self.schema)
            self.schemas.extend(schema.get('@graph', [schema]))
            self.schema = None

    def handle_data(self, data):
        if self.capture == 'title':
            self.title += data
        elif self.capture == 'h1':
            self.h1[-1] += data
        if self.schema is not None:
            self.schema += data
        if self.in_main and self.question is not None:
            if self.question_heading:
                self.question += data
            else:
                self.answer.append(data)


def text_only(html):
    class Text(HTMLParser):
        def __init__(self):
            super().__init__()
            self.parts = []

        def handle_data(self, data):
            self.parts.append(data)

        def handle_starttag(self, tag, attrs):
            if tag in ('p', 'li', 'br'):
                self.parts.append(' ')

    parser = Text()
    parser.feed(html)
    return normalized(''.join(parser.parts))


def sitemap_urls(xml):
    return [node.text for node in ET.fromstring(xml).findall('.//{*}loc')]


def snapshot(pages):
    titles = Counter(page.title for page in pages.values())
    descriptions = Counter(page.meta.get('description', '') for page in pages.values())
    return {
        'captured_at': datetime.now(timezone.utc).isoformat(),
        'sitemap_urls': len(pages),
        'generated_urls': [url for url in pages if '/generated/' in url],
        'duplicate_titles': {title: count for title, count in titles.items() if count > 1},
        'duplicate_descriptions': {description: count for description, count in descriptions.items() if count > 1},
        'missing_h1': [url for url, page in pages.items() if not page.h1],
        'missing_metadata': [url for url, page in pages.items() if not page.title or not page.meta.get('description') or not page.canonicals],
        'missing_share_image_alt': [url for url, page in pages.items() if not page.meta.get('og:image:alt')],
        'missing_breadcrumbs': [url for url, page in pages.items() if url != BASE and
                                not any(schema.get('@type') == 'BreadcrumbList' for schema in page.schemas)],
        'search_console_data': 'Not available in this crawl; export from the verified owner account.',
    }


def live_snapshot(base):
    def get(url):
        request = Request(url, headers={'User-Agent': 'EspDesktop-Docs-Verification/1.0 (+https://github.com/jtenniswood/espdesktop)'})
        with urlopen(request, timeout=30) as response:
            return response.read().decode()

    urls = sitemap_urls(get(urljoin(base, 'sitemap.xml')))
    with ThreadPoolExecutor(max_workers=6) as executor:
        return snapshot(dict(zip(urls, executor.map(lambda url: Page(get(url)), urls))))


def check_markdown_guides(dist, pages):
    errors = []
    index_file = dist / 'llms.txt'
    if not index_file.is_file():
        return ['Missing plain-text docs index (llms.txt)']
    index = index_file.read_text()
    if not index.startswith('# EspDesktop\n'):
        errors.append('The plain-text docs index must start with the project name')

    expected = set()
    for url, page in pages.items():
        markdown_url = url + ('index.md' if url.endswith('/') else '.md')
        expected.add(markdown_url)
        if page.described_by != [BASE + 'llms.txt'] or page.markdown_alternates != [markdown_url]:
            errors.append(f'Missing plain-text discovery links: {url}')
        file = dist / markdown_url.removeprefix(BASE)
        if not file.is_file():
            errors.append(f'Missing Markdown edition: {url}')
            continue
        guide = file.read_text()
        if not guide.startswith('# ') or f'[Original EspDesktop guide]({url})' not in guide:
            errors.append(f'Markdown edition needs a heading and original page link: {url}')
        elif len(page.h1) == 1 and normalized(guide.splitlines()[0][2:]) != normalized(page.h1[0]):
            errors.append(f'Markdown heading differs from the guide: {url}')
        for link in page.links:
            if link.startswith('https://github.com/jtenniswood/espdesktop/releases/download/') and link not in guide:
                errors.append(f'Markdown edition omitted a release download: {url}')

    links = [url for url in re.findall(r'^- \[[^\]]+\]\((https://[^)\s]+)\)', index, re.MULTILINE)
             if url.startswith(BASE)]
    if len(links) != len(set(links)) or set(links) != expected:
        errors.append('The plain-text docs index must list each public Markdown edition once')
    markdown_files = {BASE + file.relative_to(dist).as_posix() for file in dist.rglob('*.md')}
    if markdown_files != expected:
        errors.append(f'Markdown editions must match public guides: {sorted(markdown_files ^ expected)}')
    return errors


def check_product_facts(dist, pages):
    facts = json.loads((ROOT / 'docs/.vitepress/product-facts.json').read_text())
    devices = json.loads((ROOT / 'devices/manifest.json').read_text())['devices']
    release = json.loads((ROOT / 'product/generated/companion_compatibility.json').read_text())
    info = plistlib.loads((ROOT / 'macos/EspDesktop/Packaging/Info.plist').read_bytes())
    errors = []

    if release['supportedDevices'] != [facts['displaySlug']]:
        errors.append('Discovery facts must match the Companion-supported displays')
    device = devices[facts['displaySlug']]
    manufacturer, model = device['public']['name'].split(' ', 1)
    size = device['public']['screenSize'].split(' ', 1)[0]
    chip = device['firmware']['build']['chip']
    if facts['displayLabel'] != f'{size}-inch {manufacturer} {chip} {model}':
        errors.append('Discovery display label must match the device manifest')
    if facts['minimumMacOS'] != info['LSMinimumSystemVersion'].removesuffix('.0'):
        errors.append('Discovery macOS minimum must match the packaged app')

    required = [
        facts['displayLabel'], facts['macProcessor'], f"macOS {facts['minimumMacOS']} or newer",
        facts['displayWiFiBand'], facts['matchedRelease'],
    ]
    for label, copy in [
        ('README', (ROOT / 'README.md').read_text()),
        ('HTML FAQ', ' '.join(answer for _question, answer in pages[BASE + 'reference/faq'].faq)),
        ('Markdown FAQ', (dist / 'reference/faq.md').read_text()),
        ('AI reading index', (dist / 'llms.txt').read_text()),
    ]:
        for term in required:
            if term not in copy:
                errors.append(f'{label} omitted the supported product fact: {term}')
    return errors


def check_build(dist):
    errors = []
    pages = {}
    urls = sitemap_urls((dist / 'sitemap.xml').read_text())
    profiles = json.loads((dist / 'device-profiles.json').read_text())['devices']
    release_devices = json.loads((ROOT / 'product/release_devices.json').read_text())
    artifact_only = set(release_devices.get('artifactOnlyDevices', []))
    manual_install_guides = {
        'guition-esp32-p4-jc1060p470-v3': 'screens/jc1060p470-v3',
        'guition-esp32-p4-jc8012p4a1-v3': 'screens/jc8012p4a1-v3',
    }
    for profile in json.loads((ROOT / 'docs/public/device-profiles.json').read_text())['devices']:
        path = profile['docsPath'].lstrip('/')
        if (profile['slug'] in artifact_only and BASE + path in urls
                and manual_install_guides.get(profile['slug']) != path):
            errors.append(f"Artifact-only device has an unexpected published guide: {profile['slug']}")
    if artifact_only.intersection(profile['slug'] for profile in profiles):
        errors.append('Artifact-only devices appear in the published device profiles')
    for slug, path in manual_install_guides.items():
        if BASE + path not in urls:
            errors.append(f'Missing manual installation guide: {slug}')
    if len(urls) != len(set(urls)):
        errors.append('Duplicate URL in sitemap')
    for url in urls:
        if not url.startswith(BASE):
            errors.append(f'Sitemap URL outside the docs site: {url}')
            continue
        relative = url[len(BASE):]
        file = dist / (relative + 'index.html' if relative.endswith('/') or not relative else relative + '.html')
        page = Page(file.read_text(), heading_faq=relative == 'reference/faq')
        pages[url] = page
        if '/generated/' in url or url.endswith('/card-types/weather-forecast'):
            errors.append(f'Internal or retired page in sitemap: {url}')
        if not page.title or not page.meta.get('description') or not page.meta.get('og:description'):
            errors.append(f'Missing page metadata: {url}')
        if page.canonicals != [url]:
            errors.append(f'Incorrect canonical: {url}: {page.canonicals}')
        if len(page.h1) != 1:
            errors.append(f'Expected one main heading: {url}')
        if 'noindex' in page.meta.get('robots', ''):
            errors.append(f'Noindex page in sitemap: {url}')
        if 'max-image-preview:large' not in page.meta.get('robots', '').split(','):
            errors.append(f'Large image previews not enabled: {url}')
        if 'Espcontrol' in page.title:
            errors.append(f'Inconsistent brand spelling: {url}')
        if page.meta.get('og:url') != url:
            errors.append(f'Share URL does not match the canonical URL: {url}')
        for field in ('title', 'description', 'image', 'image:alt'):
            value = page.meta.get(f'og:{field}', '')
            if not value.strip() or page.meta.get(f'twitter:{field}') != value:
                errors.append(f'Missing or inconsistent share {field}: {url}')
        share_image = page.meta.get('og:image', '')
        if not share_image.startswith(BASE) or not (dist / share_image.removeprefix(BASE)).is_file():
            errors.append(f'Missing bundled share image: {url}: {share_image}')
        if not all(page.meta.get(f'og:image:{size}', '').isdigit() and int(page.meta[f'og:image:{size}']) > 0
                   for size in ('width', 'height')):
            errors.append(f'Missing share image dimensions: {url}')

        site_schema = [entry for entry in page.schemas if entry.get('@type') == 'WebSite']
        if [entry.get('url') for entry in site_schema] != ([BASE] if url == BASE else []):
            errors.append(f'Website structured data should identify the homepage: {url}')
        breadcrumb_schema = [entry for entry in page.schemas if entry.get('@type') == 'BreadcrumbList']
        trails = [[(item.get('position'), item.get('item')) for item in entry.get('itemListElement', [])]
                  for entry in breadcrumb_schema]
        if url == BASE:
            if trails:
                errors.append('Homepage must have no breadcrumb trail')
        elif len(trails) != 1 or len(trails[0]) not in (2, 3):
            errors.append(f'Incorrect breadcrumb length: {url}')
        else:
            trail = trails[0]
            expected_positions = list(range(1, len(trail) + 1))
            if (trail[0] != (1, BASE) or trail[-1] != (len(trail), url)
                    or [pos for pos, _item in trail] != expected_positions
                    or any(item not in urls for _pos, item in trail)):
                errors.append(f'Incorrect breadcrumb trail: {url}')

    homepage_schemas = pages[BASE].schemas
    software = [entry for entry in homepage_schemas if entry.get('@type') == 'SoftwareApplication']
    sites = [entry for entry in homepage_schemas if entry.get('@type') == 'WebSite']
    if (len(software) != 1 or len(sites) != 1 or not software[0].get('@id')
            or sites[0].get('about') != {'@id': software[0]['@id']}):
        errors.append('The homepage website data must identify one EspDesktop software application')
    else:
        help_page = software[0].get('softwareHelp')
        if not isinstance(help_page, dict) or help_page.get('@type') != 'WebPage':
            errors.append('Software help structured data must describe a web page')
            help_page = {}
        for label, link in [('installUrl', software[0].get('installUrl')), ('softwareHelp', help_page.get('url'))]:
            target = urlsplit(link if isinstance(link, str) else '')
            target_page = pages.get(target._replace(fragment='').geturl())
            if target_page is None or (target.fragment and unquote(target.fragment) not in target_page.ids):
                errors.append(f'Software {label} must point to a published page or section: {link}')

    report = snapshot(pages)
    groups = json.loads((ROOT / 'docs/.vitepress/public-guides.json').read_text())
    shortcut_guides = json.loads((ROOT / 'docs/.vitepress/shortcut-guides.json').read_text())
    windows_templates = ROOT / 'product/v2/app_shortcuts/platforms/windows'
    shortcut_slugs = set(shortcut_guides) | {file.stem for file in windows_templates.glob('*.json')}
    groups['Application shortcuts'] = [f'reference/shortcut-presets/{slug}.md' for slug in shortcut_slugs]
    mac_docs = {
        BASE + (path.removesuffix('index.md') if path == 'index.md' or path.endswith('/index.md')
                else path.removesuffix('.md'))
        for paths in groups.values() for path in paths
    }
    if unexpected_pages := set(pages) - mac_docs:
        errors.append(f'Unexpected sitemap pages: {sorted(unexpected_pages)}')
    if missing_pages := mac_docs - set(pages):
        errors.append(f'Missing sitemap pages: {sorted(missing_pages)}')
    errors.extend(check_markdown_guides(dist, pages))
    errors.extend(check_product_facts(dist, pages))
    for field in ('duplicate_titles', 'duplicate_descriptions'):
        if report[field]:
            errors.append(f'{field}: {report[field]}')

    paths = {url: set() for url in pages}
    for url, page in pages.items():
        for image in page.images:
            source = urljoin(url, image.get('src', ''))
            decorative = image.get('aria-hidden') == 'true' or image.get('role') in ('none', 'presentation')
            if 'alt' not in image:
                errors.append(f'Missing image alt attribute: {url}: {source}')
            elif not (image['alt'] or '').strip() and not decorative:
                errors.append(f'Blank alt text on an image not marked decorative: {url}: {source}')
            if source.startswith(BASE) and not (dist / unquote(urlsplit(source).path.removeprefix('/'))).is_file():
                errors.append(f'Missing page image: {url}: {source}')
        for href in page.links:
            target = urlsplit(urljoin(url, href))
            if target.netloc != urlsplit(BASE).netloc:
                continue
            target_url = target._replace(query='', fragment='').geturl()
            if target_url.endswith('.html'):
                target_url = target_url[:-5]
            destination = pages.get(target_url)
            if destination:
                paths[url].add(target_url)
                if target.fragment and unquote(target.fragment) not in destination.ids:
                    errors.append(f'Broken anchor from {url}: {href}')
            else:
                relative = unquote(target.path.removeprefix('/'))
                if not (dist / relative).is_file():
                    errors.append(f'Broken or retired link from {url}: {href}')

    reachable = set()
    pending = [BASE]
    while pending:
        url = pending.pop()
        if url not in reachable:
            reachable.add(url)
            pending.extend(paths.get(url, set()) - reachable)
    if set(pages) - reachable:
        errors.append(f'Sitemap pages have no link path from the homepage: {sorted(set(pages) - reachable)}')

    missing = Page((dist / '404.html').read_text())
    if 'noindex' not in missing.meta.get('robots', '') or missing.canonicals:
        errors.append('The 404 page must stay out of search and have no canonical URL')
    for path in ('editor/index.html', 'editor-demo/index.html'):
        page = Page((dist / path).read_text())
        if 'noindex' not in page.meta.get('robots', ''):
            errors.append(f'The editor must stay out of search: {path}')

    faq_answers_verified = 0
    for url, page in pages.items():
        schemas = [schema for schema in page.schemas if schema.get('@type') == 'FAQPage']
        if not page.faq and not schemas and url not in (
            BASE + 'reference/faq', BASE + 'obs-studio'
        ) and not url.startswith(BASE + 'reference/shortcut-presets/'):
            continue
        if len(schemas) != 1:
            errors.append(f'{url} must have exactly one generated FAQPage schema')
            continue
        actual = [(entry['name'], text_only(entry['acceptedAnswer']['text'])) for entry in schemas[0]['mainEntity']]
        if not actual or actual != page.faq:
            errors.append(f'{url} FAQ structured answers differ from the rendered questions or answers')
        else:
            faq_answers_verified += len(actual)

    redirects = {
        'mac-controls/obs-studio': BASE + 'obs-studio',
        'mac-controls/obs-studio/studio-controls': BASE + 'obs-studio/studio-controls',
        'mac-controls/obs-studio/scene-control-and-mixing': BASE + 'obs-studio/scene-control-and-mixing',
        'mac-controls/obs-studio/audio-controls': BASE + 'obs-studio/audio-controls',
        'windows-preview': BASE + 'windows',
        'card-types/climate': 'https://jtenniswood.github.io/espcontrol/card-types/climate',
        'getting-started/mac-app': BASE + 'macos',
        'getting-started/install': BASE + 'screens/4848s040#install',
        'getting-started/c6-recovery': 'https://jtenniswood.github.io/espcontrol/getting-started/troubleshooting#a-p4-panel-has-unreliable-wifi',
        'immich/installation': 'https://jtenniswood.github.io/espcontrol/immich/#installation',
        'screens/p4-86': 'https://jtenniswood.github.io/espcontrol/screens/p4-86',
        'screens/jc8012p4a1-v2': 'https://jtenniswood.github.io/espcontrol/screens/jc8012p4a1-v2',
        'screens/jc8012p4a1-v1': 'https://jtenniswood.github.io/espcontrol/screens/jc8012p4a1-v1',
        'screens/jc8012p4a1': 'https://jtenniswood.github.io/espcontrol/screens/jc8012p4a1',
        'screens/jc4880p443': 'https://jtenniswood.github.io/espcontrol/screens/jc4880p443',
        'screens/jc1060p470-v2': 'https://jtenniswood.github.io/espcontrol/screens/jc1060p470-v2',
        'screens/jc1060p470-v1': 'https://jtenniswood.github.io/espcontrol/screens/jc1060p470-v1',
        'screens/jc1060p470': 'https://jtenniswood.github.io/espcontrol/screens/jc1060p470',
        'features/setup': BASE + 'features/home',
        'reference/request-device-support': BASE + 'screens/4848s040',
        'screens/index': BASE + 'getting-started/choose-a-display',
        'card-types/companion': BASE + '#what-you-can-control',
        'card-types/weather-forecast': 'https://jtenniswood.github.io/espcontrol/',
        'card-types/index': 'https://jtenniswood.github.io/espcontrol/',
        'features/settings': BASE + 'settings/system',
        'features/backup': BASE + 'settings/backup',
        'features/media-cover-art': BASE + 'settings/screen',
        'mac-controls/statistics': BASE + 'reference/mac-controls-by-release#mac-statistics-and-volume',
        'mac-controls/volume': BASE + 'reference/mac-controls-by-release#mac-statistics-and-volume',
        'guides/index': 'https://jtenniswood.github.io/espcontrol/',
        'immich/index': 'https://jtenniswood.github.io/espcontrol/immich/',
        'generated/companion-compatibility': BASE + 'reference/companion-compatibility',
        'generated/cards/capabilities': BASE + '#what-you-can-control',
        'generated/cards/runtime-coverage': 'https://github.com/jtenniswood/espdesktop/blob/main/dev-docs/generated/card-runtime-coverage.md',
    }
    redirects['screens/jc4880p443-v3'] = 'https://jtenniswood.github.io/espcontrol/screens/jc4880p443-v3'
    screen_guides = {
        '4848s040': (BASE + 'screens/4848s040', BASE + 'screens/4848s040#install'),
        'jc1060p470': ('https://jtenniswood.github.io/espcontrol/screens/jc1060p470', 'https://jtenniswood.github.io/espcontrol/screens/jc1060p470'),
        'jc1060p470-v3': (BASE + 'screens/jc1060p470-v3', BASE + 'screens/jc1060p470-v3#install'),
        'jc1060p470-v2': ('https://jtenniswood.github.io/espcontrol/screens/jc1060p470-v2', 'https://jtenniswood.github.io/espcontrol/screens/jc1060p470-v2'),
        'jc4880p443': ('https://jtenniswood.github.io/espcontrol/screens/jc4880p443', 'https://jtenniswood.github.io/espcontrol/screens/jc4880p443'),
        'jc4880p443-v3': ('https://jtenniswood.github.io/espcontrol/screens/jc4880p443-v3', 'https://jtenniswood.github.io/espcontrol/screens/jc4880p443-v3'),
        'jc8012p4a1': ('https://jtenniswood.github.io/espcontrol/screens/jc8012p4a1', 'https://jtenniswood.github.io/espcontrol/screens/jc8012p4a1'),
        'jc8012p4a1-v2': ('https://jtenniswood.github.io/espcontrol/screens/jc8012p4a1-v2', 'https://jtenniswood.github.io/espcontrol/screens/jc8012p4a1-v2'),
        'jc8012p4a1-v3': (BASE + 'screens/jc8012p4a1-v3', BASE + 'screens/jc8012p4a1-v3#install'),
        'p4-86': ('https://jtenniswood.github.io/espcontrol/screens/p4-86', 'https://jtenniswood.github.io/espcontrol/screens/p4-86'),
    }
    for model, (grid, install) in screen_guides.items():
        redirects[f'generated/screens/{model}-grid'] = grid
        redirects[f'generated/screens/{model}-install'] = install
    baseline = json.loads((ROOT / 'dev-docs/hosting/seo-baseline-2026-09-22.json').read_text())
    for url in baseline['generated_urls']:
        if url.removeprefix(PREVIOUS_BASE) not in redirects:
            errors.append(f'Previously published generated page has no redirect: {url}')
    for path, destination in redirects.items():
        file = dist / (path + '.html')
        if not file.is_file():
            errors.append(f'Missing retired-page redirect: {path}')
            continue
        page = Page(file.read_text())
        if (
            page.canonicals != [destination.split('#')[0]]
            or page.meta.get('refresh') != f'0; url={destination}'
            or destination not in page.links
        ):
            errors.append(f'Broken retired-page redirect: {path}')
        for crawler in ('robots', 'googlebot'):
            directives = page.meta.get(crawler, '').lower().split(',')
            if any(value.strip() in {'noindex', 'none'} for value in directives):
                errors.append(f'Retired-page redirect blocks indexing with {crawler}: {path}')
        if destination.startswith(BASE):
            target = urlsplit(destination)
            target_page = pages.get(target._replace(fragment='').geturl())
            if not target_page or (target.fragment and unquote(target.fragment) not in target_page.ids):
                errors.append(f'Broken redirect destination: {path}: {destination}')
    for file in (dist / 'generated').rglob('*.html'):
        if file.relative_to(dist).with_suffix('').as_posix() not in redirects:
            errors.append(f'Generated fragment is still published: {file.relative_to(dist)}')
    robots = dist / 'robots.txt'
    if not robots.is_file() or f'Sitemap: {BASE}sitemap.xml' not in robots.read_text().splitlines():
        errors.append('Host-root robots.txt must announce the public sitemap')

    if errors:
        raise SystemExit('\n'.join(sorted(set(errors))))
    report['faq_answers_verified'] = faq_answers_verified
    print(f'Docs site checks passed: {len(pages)} reachable canonical pages with share metadata and Markdown editions, '
          f'{faq_answers_verified} matching FAQ answers, {len(redirects)} redirects; links, images and breadcrumbs checked.')
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=ROOT / 'docs/.vitepress/dist')
    parser.add_argument('--base-url', help='Read-only live sitemap crawl instead of checking the local build')
    parser.add_argument('--output', type=Path, help='Write the measured technical baseline as JSON')
    args = parser.parse_args()
    result = live_snapshot(args.base_url) if args.base_url else check_build(args.dist)
    if args.output:
        args.output.write_text(json.dumps(result, indent=2) + '\n')
    elif args.base_url:
        print(json.dumps(result, indent=2))
