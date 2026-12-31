import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

import App from '../../App';

import {
  featuredPhotographs,
  photographs,
  sortPhotographs,
} from '../../data/photographs';

import {
  getAppPathname,
  photographyHref,
} from '../../util/navigation';

import { archiveLayout, categoryFromSearch, justifyRows } from './photographyPage';

import {
  PhotographyDetails,
  formatCameraName,
  resetPhotographyPreloadsForTests,
} from '../photography/photographyLightbox';


beforeEach(() => {
  resetPhotographyPreloadsForTests();

  window.history.replaceState({}, '', '/photography/');

  document.documentElement.classList.remove(
    'overlay-open',
    'layout-changing',
  );

  document.body.removeAttribute('style');

  if (!document.querySelector('link[rel="canonical"]')) {
    const canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.append(canonical);
  }
});


// The editor route is a lazy chunk whose first evaluation (hundreds of modules
// plus editor.css through jsdom's CSS parser) costs ~1.3 s in isolation and
// several seconds under a full parallel run. Load it once here, under its own
// budget, so the navigation test measures navigation rather than cold imports.
beforeAll(async () => {
  await import('./photoEditorPage');
}, 30000);


afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});


test('renders the photography page and curated photographs', async () => {
  render(<App />);

  expect(
    await screen.findByRole('heading', { level: 1, name: 'Huynh Photography' }),
  ).toBeInTheDocument();

  const renderedItems = [
    ...document.querySelectorAll('[data-photo-slug]'),
  ];

  expect(renderedItems).toHaveLength(photographs.length);

  const renderedSlugs = renderedItems.map(
    (item) => item.dataset.photoSlug,
  );

  expect(new Set(renderedSlugs).size).toBe(photographs.length);

  photographs.forEach((photograph) => {
    expect(renderedSlugs).toContain(photograph.slug);
  });

  expect(document.title).toBe('Photography Portfolio | Quang Huynh');
  expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://quanghuynh.com/photography/');
});


test('accepts the photography pathname without a trailing slash', async () => {
  window.history.replaceState({}, '', '/photography');

  render(<App />);

  expect(
    await screen.findByRole('heading', { level: 1, name: 'Huynh Photography' }),
  ).toBeInTheDocument();

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});


test('opens a photograph, navigates to the next photograph, and closes', async () => {
  const orderedPhotographs = sortPhotographs(photographs);

  const firstPhotograph = orderedPhotographs[0];
  const secondPhotograph = orderedPhotographs[1];

  render(<App />);

  fireEvent.click(
    await screen.findByRole('link', {
      name: `Open photograph: ${firstPhotograph.caption}`,
    }),
  );

  expect(window.location.hash).toBe(`#${firstPhotograph.slug}`);

  expect(
    screen.getByRole('dialog', {
      name: new RegExp(firstPhotograph.caption, 'i'),
    }),
  ).toBeInTheDocument();

  fireEvent.click(
    screen.getByRole('button', { name: 'Next photograph' }),
  );

  expect(window.location.hash).toBe(`#${secondPhotograph.slug}`);

  expect(
    screen.getByRole('dialog', {
      name: new RegExp(secondPhotograph.caption, 'i'),
    }),
  ).toBeInTheDocument();

  const entries = window.history.length;
  fireEvent.click(
    screen.getByRole('button', { name: 'Close photograph' }),
  );

  // The viewer closes at once; the address bar follows when the browser's Back arrives.
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await waitFor(() => expect(window.location.hash).toBe(''));
  expect(window.history.length).toBe(entries);
});


test('Escape closes the viewer and restores focus to its thumbnail', async () => {
  const orderedPhotographs = sortPhotographs(photographs);
  const firstPhotograph = orderedPhotographs[0];

  render(<App />);

  const trigger = await screen.findByRole('link', {
    name: `Open photograph: ${firstPhotograph.caption}`,
  });

  fireEvent.click(trigger);

  expect(
    screen.getByRole('button', { name: 'Close photograph' }),
  ).toHaveFocus();

  expect(
    document.querySelector('.photography-page'),
  ).toHaveAttribute('inert');

  expect(document.documentElement).toHaveClass('overlay-open');

  fireEvent.keyDown(document, { key: 'Escape' });

  await waitFor(() => {
    expect(trigger).toHaveFocus();
  });

  expect(window.location.hash).toBe('');

  expect(
    document.querySelector('.photography-page'),
  ).not.toHaveAttribute('inert');

  await waitFor(() => {
    expect(document.documentElement).not.toHaveClass('overlay-open');
  });
});


test('previous and next navigation stop at collection boundaries', async () => {
  const orderedPhotographs = sortPhotographs(photographs);

  const firstPhotograph = orderedPhotographs[0];
  const lastPhotograph =
    orderedPhotographs[orderedPhotographs.length - 1];

  render(<App />);

  fireEvent.click(
    await screen.findByRole('link', {
      name: `Open photograph: ${firstPhotograph.caption}`,
    }),
  );

  expect(
    screen.getByRole('button', { name: 'Previous photograph' }),
  ).toBeDisabled();

  fireEvent.keyDown(document, { key: 'ArrowLeft' });

  expect(window.location.hash).toBe(`#${firstPhotograph.slug}`);

  act(() => {
    window.history.replaceState(
      {},
      '',
      photographyHref(lastPhotograph.slug),
    );

    window.dispatchEvent(
      new Event('portfolio:locationchange'),
    );
  });

  expect(
    screen.getByRole('button', { name: 'Next photograph' }),
  ).toBeDisabled();

  fireEvent.keyDown(document, { key: 'ArrowRight' });

  expect(window.location.hash).toBe(`#${lastPhotograph.slug}`);
});


test('opens a photograph directly from its hash', async () => {
  const photograph = photographs.find(
    ({ id }) => id === 'IMGP0739',
  ) ?? photographs[0];

  window.history.replaceState(
    {},
    '',
    photographyHref(photograph.slug),
  );

  render(<App />);

  expect(
    await screen.findByRole('dialog', {
      name: new RegExp(photograph.caption, 'i'),
    }),
  ).toBeInTheDocument();

  expect(window.location.hash).toBe(`#${photograph.slug}`);
});


test('invalid photograph hashes do not open the viewer', async () => {
  window.history.replaceState(
    {},
    '',
    '/photography/#not-a-real-photo',
  );

  render(<App />);

  expect(
    await screen.findByText(/could not be found/i),
  ).toBeInTheDocument();

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});


// One history entry per viewing: steps replace it, so Back closes the viewer from any photograph
// and Forward reopens the photograph that was left. Closing with the button is the same Back.
test('Back and Forward restore photograph viewer state', async () => {
  const [firstPhotograph, secondPhotograph, thirdPhotograph] = sortPhotographs(photographs);

  render(<App />);

  fireEvent.click(await screen.findByRole('link', { name: `Open photograph: ${firstPhotograph.caption}` }));
  const entries = window.history.length;
  fireEvent.click(screen.getByRole('button', { name: 'Next photograph' }));
  expect(window.location.hash).toBe(`#${secondPhotograph.slug}`);
  expect(window.history.length).toBe(entries);

  await act(async () => { window.history.back(); });
  await waitFor(() => expect(window.location.hash).toBe(''));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  await act(async () => { window.history.forward(); });
  await waitFor(() => expect(window.location.hash).toBe(`#${secondPhotograph.slug}`));
  expect(screen.getByRole('dialog', { name: new RegExp(secondPhotograph.caption, 'i') })).toBeInTheDocument();

  // Reopened by Forward, the viewer still steps in place and closes back to the gallery.
  fireEvent.click(screen.getByRole('button', { name: 'Next photograph' }));
  expect(window.location.hash).toBe(`#${thirdPhotograph.slug}`);
  fireEvent.click(screen.getByRole('button', { name: 'Close photograph' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await waitFor(() => expect(window.location.hash).toBe(''));
  await act(async () => { window.history.forward(); });
  await waitFor(() => expect(window.location.hash).toBe(`#${thirdPhotograph.slug}`));
  expect(window.history.length).toBe(entries);
});

// A direct link has no gallery entry beneath it: closing replaces the photo's entry with the
// gallery instead of leaving the site.
test('closing a directly linked photograph replaces its entry with the gallery', async () => {
  const [, secondPhotograph, thirdPhotograph] = sortPhotographs(photographs);
  window.history.replaceState(null, '', `/photography/#${secondPhotograph.slug}`);
  const entries = window.history.length;
  render(<App />);
  await screen.findByRole('dialog', { name: new RegExp(secondPhotograph.caption, 'i') });
  fireEvent.click(screen.getByRole('button', { name: 'Next photograph' }));
  expect(window.location.hash).toBe(`#${thirdPhotograph.slug}`);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(`${window.location.pathname}${window.location.hash}`).toBe('/photography/');
  expect(window.history.length).toBe(entries);
});

test('sorts photographs chronologically without mutating input', () => {
  const input = [
    {
      id: 'missing',
      capturedAt: null,
      curatedOrder: 3,
    },
    {
      id: 'newer',
      capturedAt: '2026-05-01T12:00:00Z',
      curatedOrder: 2,
    },
    {
      id: 'older',
      capturedAt: '2025-05-01T12:00:00Z',
      curatedOrder: 1,
    },
  ];

  const originalOrder = input.map(({ id }) => id);

  expect(
    sortPhotographs(input, 'newest').map(({ id }) => id),
  ).toEqual([
    'newer',
    'older',
    'missing',
  ]);

  expect(
    sortPhotographs(input, 'oldest').map(({ id }) => id),
  ).toEqual([
    'older',
    'newer',
    'missing',
  ]);

  expect(input.map(({ id }) => id)).toEqual(originalOrder);
});


test('changing the gallery order renders photographs in chronological order', async () => {
  render(<App />);

  await screen.findByRole('heading', { level: 1, name: 'Huynh Photography' });

  fireEvent.change(
    screen.getByLabelText('Order'),
    {
      target: {
        value: 'newest',
      },
    },
  );

  const expected = sortPhotographs(
    photographs,
    'newest',
  );

  const renderedItems = [
    ...document.querySelectorAll('[data-photo-slug]'),
  ];

  expect(
    renderedItems.map(
      (item) => item.dataset.photoSlug,
    ),
  ).toEqual(
    expected.map(({ slug }) => slug),
  );
});


test('photography details handle partial metadata without placeholders', () => {
  render(
    <PhotographyDetails
      photograph={{
        id: 'DIBS2164',
        curatedOrder: 3,
        caption: 'A quiet moment on the grass at Cornell',
        capturedAt: '2026-04-04T16:56:19.000Z',
      }}
    />,
  );

  expect(
    screen.getByText('No. 03'),
  ).toBeInTheDocument();

  expect(
    screen.queryByText(/unknown/i),
  ).not.toBeInTheDocument();

  expect(
    screen.queryByText(/^Lens$/i),
  ).not.toBeInTheDocument();

  expect(
    screen.queryByText(/^ISO$/i),
  ).not.toBeInTheDocument();
});

test('photography details display the Tamron alias while keeping the existing EXIF value', () => {
  const photograph = photographs.find(({ lens }) => lens === 'E 28-75mm F2.8 A063');
  expect(photograph).toBeDefined();
  render(<PhotographyDetails photograph={photograph} />);

  expect(screen.getByText('Tamron 28-75mm F/2.8 Di III VXD G2')).toBeInTheDocument();
  expect(screen.queryByText('E 28-75mm F2.8 A063')).not.toBeInTheDocument();
  expect(photograph.lens).toBe('E 28-75mm F2.8 A063');
});


test('photography details render available camera metadata', () => {
  render(
    <PhotographyDetails
      photograph={{
        id: 'metadata-test',
        caption: 'Test photograph',
        capturedAt: '2026-10-02T10:39:26.000Z',
        camera: 'SONY ILCE-6400',
        lens: 'FE 28-70mm F3.5-5.6 OSS',
        focalLength: 31,
        aperture: 10,
        shutterSpeed: 0.01,
        iso: 100,
      }}
    />,
  );

  expect(
    screen.getByText('Sony A6400'),
  ).toBeInTheDocument();
  expect(screen.getByText('FE 28-70mm F3.5-5.6 OSS')).toBeInTheDocument();

  expect(
    screen.getByText('31 mm'),
  ).toBeInTheDocument();

  expect(
    screen.getByText('f/10'),
  ).toBeInTheDocument();

  expect(
    screen.getByText('1/100 s'),
  ).toBeInTheDocument();

  expect(
    screen.getByText('ISO'),
  ).toBeInTheDocument();

  expect(
    screen.getByText('100'),
  ).toBeInTheDocument();

  expect(
    screen.queryByText(/unknown/i),
  ).not.toBeInTheDocument();
});


test('builds photography URLs for root and GitHub Pages base paths', () => {
  expect(
    photographyHref('IMGP0579', '/'),
  ).toBe('/photography/#IMGP0579');

  expect(
    photographyHref('IMGP0579', '/portfolio/'),
  ).toBe('/portfolio/photography/#IMGP0579');

  expect(
    photographyHref(undefined, '/portfolio/'),
  ).toBe('/portfolio/photography/');

  expect(
    getAppPathname(
      '/portfolio/photography/',
      '/portfolio/',
    ),
  ).toBe('/photography');
});


test('the About photography modal opens the full photography page', async () => {
  window.history.replaceState({}, '', '/about');

  render(<App />);

  const photographyHeading =
    await screen.findByRole(
      'heading',
      { name: 'Photography' },
    );

  const photographyArticle =
    photographyHeading.closest('article');

  fireEvent.click(
    photographyArticle.querySelector(
      '.interest-view-more',
    ),
  );

  expect(
    screen.getByRole('dialog', {
      name: 'Photography by Quang',
    }),
  ).toBeInTheDocument();

  fireEvent.click(
    screen.getByRole('link', {
      name: 'View all',
    }),
  );

  expect(
    await screen.findByRole('heading', {
      name: 'Featured',
    }),
  ).toBeInTheDocument();

  expect(window.location.pathname).toBe(
    '/photography/',
  );

  expect(
    screen.queryByRole('dialog', {
      name: 'Photography by Quang',
    }),
  ).not.toBeInTheDocument();

  await waitFor(() => {
    expect(
      document.documentElement,
    ).not.toHaveClass('overlay-open');
  });
});

test('featured is a restrained selection and every photograph stays in the collection', async () => {
  render(<App />);

  await screen.findByRole('heading', { name: 'Featured' });

  const featuredSlugs = [...document.querySelectorAll('[data-featured-slug]')].map((item) => item.dataset.featuredSlug);
  expect(featuredSlugs).toEqual(featuredPhotographs.map(({ slug }) => slug));
  expect(featuredSlugs.length).toBeGreaterThan(0);
  expect(featuredSlugs.length).toBeLessThan(photographs.length / 2);

  const collectionSlugs = new Set([...document.querySelectorAll('[data-photo-slug]')].map((item) => item.dataset.photoSlug));
  featuredSlugs.forEach((slug) => expect(collectionSlugs).toContain(slug));
});


test('category filters narrow the collection and All restores it', async () => {
  render(<App />);

  await screen.findByRole('heading', { name: 'All photographs' });

  const filters = screen.getByRole('group', { name: 'Filter photographs by category' });
  fireEvent.click(within(filters).getByRole('button', { name: /^Automotive/ }));

  const automotive = photographs.filter(({ category }) => category === 'Automotive');
  const shown = [...document.querySelectorAll('[data-photo-slug]')].map((item) => item.dataset.photoSlug);
  expect(shown.sort()).toEqual(automotive.map(({ slug }) => slug).sort());
  expect(within(filters).getByRole('button', { name: /^Automotive/ })).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(within(filters).getByRole('button', { name: /^All/ }));
  expect(document.querySelectorAll('[data-photo-slug]')).toHaveLength(photographs.length);
});


test('a photograph opened from Featured steps through the featured sequence', async () => {
  const [first, second] = featuredPhotographs;

  render(<App />);

  fireEvent.click(
    await screen.findByRole('link', { name: `View photograph: ${first.caption}` }),
  );

  expect(window.location.hash).toBe(`#${first.slug}`);

  fireEvent.click(screen.getByRole('button', { name: 'Next photograph' }));

  expect(window.location.hash).toBe(`#${second.slug}`);
});


test('camera names are shown in readable form, never as raw EXIF model codes', () => {
  expect(formatCameraName('SONY ILCE-6400')).toBe('Sony A6400');
  expect(formatCameraName('SONY ILCE-7M3')).toBe('Sony A7 III');
  expect(formatCameraName('SONY ILCE-6700')).toBe('Sony A6700');
  expect(formatCameraName('SONY DSC-W550')).toBe('Sony Cyber-shot W550');

  photographs
    .filter(({ camera }) => camera)
    .forEach(({ camera }) => {
      expect(formatCameraName(camera)).not.toMatch(/ILCE|^[A-Z]{3,} /);
    });
});

test('collections index lists each category with its real count and opens it in the archive', async () => {
  render(<App />);

  await screen.findByRole('heading', { name: 'Collections' });

  const automotive = photographs.filter(({ category }) => category === 'Automotive');
  const card = screen.getByRole('button', { name: `Automotive, ${automotive.length} photographs. Show in all photographs` });
  const covers = Object.fromEntries(photographs.filter(({ collectionCover }) => collectionCover).map(({ category, id }) => [category, id]));
  expect(Object.keys(covers).sort()).toEqual([...new Set(photographs.map(({ category }) => category))].sort());
  for (const [category, id] of Object.entries(covers)) {
    const members = photographs.filter((photo) => photo.category === category);
    const coverCard = screen.getByRole('button', { name: `${category}, ${members.length} photographs. Show in all photographs` });
    expect(coverCard.querySelector('img')).toHaveAttribute('src', members.find((photo) => photo.id === id).gallerySrc);
  }

  fireEvent.click(card);

  const filters = screen.getByRole('group', { name: 'Filter photographs by category' });
  expect(within(filters).getByRole('button', { name: /^Automotive/ })).toHaveAttribute('aria-pressed', 'true');
  const shown = [...document.querySelectorAll('[data-photo-slug]')].map((item) => item.dataset.photoSlug);
  expect(shown).toEqual(automotive.map(({ slug }) => slug));
  expect(screen.getByRole('heading', { name: 'All photographs' })).toHaveFocus();
});

test('the opening photograph is an existing photograph and opens in the existing viewer', async () => {
  render(<App />);

  await screen.findByRole('heading', { level: 1, name: 'Huynh Photography' });

  const hero = document.querySelector('[data-hero-slug]');
  const photograph = photographs.find(({ slug }) => slug === hero.dataset.heroSlug);
  expect(photograph).toBeDefined();
  expect(hero.querySelector('img')).toHaveAttribute('alt', photograph.alt);
  expect(document.querySelectorAll('[data-featured-slug]')).toHaveLength(featuredPhotographs.length);
  expect(document.querySelectorAll('[data-photo-slug]')).toHaveLength(photographs.length);

  fireEvent.click(within(hero).getByRole('link', { name: `View photograph: ${photograph.caption}` }));

  expect(window.location.hash).toBe(`#${photograph.slug}`);
  expect(screen.getByRole('dialog', { name: new RegExp(photograph.caption, 'i') })).toBeInTheDocument();
});


test.each([['every photograph', ''], ['one collection', '?collection=automotive']])(
  'the viewer keeps its place when stepping on from the opening photograph, with %s listed below',
  async (_, search) => {
    window.history.replaceState({}, '', `/photography/${search}`);
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: 'Huynh Photography' });
    const position = () => document.querySelector('.photography-lightbox-count').textContent.split(' / ').map(Number);

    fireEvent.click(document.querySelector('[data-hero-slug] a'));
    const hero = window.location.hash;
    const [start, total] = position();
    for (let step = 1; step <= 3; step += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Next photograph' }));
      expect(position()).toEqual([start + step, total]);
    }
    for (let step = 0; step < 3; step += 1) fireEvent.click(screen.getByRole('button', { name: 'Previous photograph' }));
    expect(window.location.hash).toBe(hero);
  },
);


test('a discreet link opens the photo editor in-app, without a page load', async () => {
  vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('not in jsdom')));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((type) => (type === '2d' ? {} : null));
  // The export-format probe; jsdom has no encoder, so report PNG only.
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,');
  const { unmount } = render(<App />);

  const link = await screen.findByRole('link', { name: 'Open QuangEdit' });
  expect(link).toHaveAttribute('href', '/photography/editor');
  // Secondary to the photographs: a quiet section after the archive, not part of the hero.
  expect(link.closest('section.photography-editor-note')).not.toBeNull();
  expect(link.closest('header')).toBeNull();

  fireEvent.click(link);
  expect(getAppPathname(window.location.pathname)).toBe('/photography/editor');
  // The chunk was evaluated in beforeAll, so this waits only for the route render.
  expect(await screen.findByRole('heading', { level: 1, name: 'Photo editor' }, { timeout: 3000 })).toBeInTheDocument();
  expect(document.title).toBe('Photo Editor | Quang Huynh');
  // Unmount while the canvas mocks are still installed, so editor cleanup never
  // reaches jsdom's unimplemented canvas or updates state after the test.
  unmount();
});

test('modified clicks on the editor link are left to the browser', async () => {
  render(<App />);
  const link = await screen.findByRole('link', { name: 'Open QuangEdit' });
  fireEvent.click(link, { ctrlKey: true });
  expect(getAppPathname(window.location.pathname)).toBe('/photography');
});


test('a collection is a shareable URL: direct links open it, filters push history, Back and Forward restore it', async () => {
  window.history.replaceState({}, '', '/photography/?collection=automotive');
  render(<App />);

  const filters = await screen.findByRole('group', { name: 'Filter photographs by category' });
  const automotive = photographs.filter(({ category }) => category === 'Automotive');
  expect(within(filters).getByRole('button', { name: /^Automotive/ })).toHaveAttribute('aria-pressed', 'true');
  expect(document.querySelectorAll('[data-photo-slug]')).toHaveLength(automotive.length);
  expect(screen.getByRole('button', { name: /^Automotive, \d+ photographs/ })).toHaveAttribute('aria-current', 'true');

  fireEvent.click(within(filters).getByRole('button', { name: /^Nature/ }));
  expect(window.location.search).toBe('?collection=nature');
  const nature = photographs.filter(({ category }) => category === 'Nature');
  expect(document.querySelectorAll('[data-photo-slug]')).toHaveLength(nature.length);

  // Opening and closing a photograph keeps the collection.
  fireEvent.click(screen.getByRole('link', { name: `Open photograph: ${sortPhotographs(nature)[0].caption}` }));
  expect(window.location.search).toBe('?collection=nature');
  fireEvent.click(screen.getByRole('button', { name: 'Close photograph' }));
  await waitFor(() => expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe('/photography/?collection=nature'));

  act(() => {
    window.history.forward();
  });
  await waitFor(() => expect(window.location.hash).toBe(`#${sortPhotographs(nature)[0].slug}`));
  act(() => {
    window.history.go(-2);
  });
  await waitFor(() => expect(window.location.search).toBe('?collection=automotive'));
  await waitFor(() => expect(within(filters).getByRole('button', { name: /^Automotive/ })).toHaveAttribute('aria-pressed', 'true'));

  fireEvent.click(within(filters).getByRole('button', { name: /^All/ }));
  expect(window.location.search).toBe('');
  expect(document.querySelectorAll('[data-photo-slug]')).toHaveLength(photographs.length);
  expect(categoryFromSearch('?collection=unknown')).toBe('All');
});

test('the archive is laid out in justified rows: every photograph once, in order, uncropped, rows filling the width', () => {
  const ordered = sortPhotographs(photographs);
  [1440, 1024, 768, 680, 600, 390, 320].forEach((viewport) => {
    const layout = archiveLayout(viewport - 40);
    const rows = justifyRows(ordered, layout);
    expect(rows.flatMap(({ items }) => items.map(({ slug }) => slug))).toEqual(ordered.map(({ slug }) => slug));
    rows.forEach(({ items, complete, height: shown }) => {
      const aspect = items.reduce((sum, { galleryWidth, galleryHeight }) => sum + galleryWidth / galleryHeight, 0);
      const height = (layout.width - layout.gap * (items.length - 1)) / aspect;
      if (complete) expect(height).toBeGreaterThan(layout.target * .45);
      // A lone frame fills the width (a portrait on a phone stands alone rather than shrink below 160 px).
      if (complete && items.length > 1) expect(height).toBeLessThan(layout.target * 1.9);
      // Phones: no frame narrower than 160 px.
      items.forEach(({ galleryWidth, galleryHeight }) => expect((galleryWidth / galleryHeight) * shown).toBeGreaterThanOrEqual(layout.minWidth - 1e-6));
      if (complete) expect(shown).toBeCloseTo(height, 6);
    });
  });
});

// WebKit throws a SecurityError past 100 history writes per 10 s, Chromium ignores writes past
// 200. Held keys and fast swiping must stay well below that, and the viewer must keep stepping
// and closing even when the browser refuses every write.
const refuse = () => {
  throw new DOMException('Attempt to use history.pushState() more than 100 times per 10 seconds', 'SecurityError');
};
const countWrites = () => {
  const writes = [];
  for (const name of ['pushState', 'replaceState']) {
    const original = window.history[name].bind(window.history);
    vi.spyOn(window.history, name).mockImplementation((...args) => { writes.push({ name, at: Date.now() }); return original(...args); });
  }
  return writes;
};
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

test('hundreds of held-key steps stay within the history budget and the URL ends on the photograph shown', async () => {
  const ordered = sortPhotographs(photographs);
  render(<App />);
  fireEvent.click(await screen.findByRole('link', { name: `Open photograph: ${ordered[0].caption}` }));
  const entries = window.history.length;
  const writes = countWrites();

  // A held key repeats; the direction changes back and forth through the collection.
  for (let step = 0; step < 400; step += 1) {
    const key = Math.floor(step / 60) % 2 ? 'ArrowLeft' : 'ArrowRight';
    fireEvent.keyDown(document, { key, repeat: step % 60 > 0 });
  }
  const shown = screen.getByRole('dialog').getAttribute('aria-label');
  const photograph = ordered.find(({ caption }) => shown.endsWith(caption));
  // At most 60 writes in any 10 s (WebKit refuses past 100), and far fewer than the steps.
  const busiest = Math.max(...writes.map(({ at }) => writes.filter((write) => write.at >= at && write.at < at + 10_000).length));
  expect(busiest).toBeLessThanOrEqual(60);
  // The budget: 20 at once, then 4 a second (a slow run gets more refills, never more per 10 s).
  const seconds = (writes.at(-1).at - writes[0].at) / 1000;
  expect(writes.length).toBeLessThanOrEqual(20 + Math.ceil(seconds * 4) + 1);
  expect(writes.every(({ name }) => name === 'replaceState')).toBe(true);
  // The trailing write lands with the photograph shown, never an older one.
  await waitFor(() => expect(window.location.hash).toBe(`#${photograph.slug}`), { timeout: 2000 });
  expect(window.history.length).toBe(entries);

  fireEvent.click(screen.getByRole('button', { name: 'Close photograph' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await waitFor(() => expect(window.location.hash).toBe(''));
  await act(async () => { window.history.forward(); });
  await waitFor(() => expect(screen.getByRole('dialog')).toHaveAttribute('aria-label', shown));
}, 30000);

test('the viewer still steps and closes when the browser refuses history writes', async () => {
  const [firstPhotograph, , thirdPhotograph] = sortPhotographs(photographs);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

  render(<App />);
  fireEvent.click(await screen.findByRole('link', { name: `Open photograph: ${firstPhotograph.caption}` }));
  expect(window.location.hash).toBe(`#${firstPhotograph.slug}`);

  const push = vi.spyOn(window.history, 'pushState').mockImplementation(refuse);
  const replace = vi.spyOn(window.history, 'replaceState').mockImplementation(refuse);

  fireEvent.click(screen.getByRole('button', { name: 'Next photograph' }));
  fireEvent.keyDown(document, { key: 'ArrowRight' });
  expect(screen.getByRole('dialog', { name: new RegExp(thirdPhotograph.caption, 'i') })).toBeInTheDocument();
  expect(window.location.hash).toBe(`#${firstPhotograph.slug}`);
  // Observable in development, once, without interrupting the viewer.
  expect(warn).toHaveBeenCalledTimes(1);

  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(document.querySelector('.photography-page')).not.toHaveAttribute('inert');
  await waitFor(() => expect(document.documentElement).not.toHaveClass('overlay-open'));
  // Closing needs no history write: it goes Back to the gallery entry.
  await waitFor(() => expect(window.location.hash).toBe(''));

  push.mockRestore();
  replace.mockRestore();
  await pause(1200);
  expect(window.location.hash).toBe('');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('a viewer opened while the browser refuses every write still closes, and nothing is owed', async () => {
  const [firstPhotograph, secondPhotograph] = sortPhotographs(photographs);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  render(<App />);
  const link = await screen.findByRole('link', { name: `Open photograph: ${firstPhotograph.caption}` });
  const push = vi.spyOn(window.history, 'pushState').mockImplementation(refuse);
  const replace = vi.spyOn(window.history, 'replaceState').mockImplementation(refuse);
  const back = vi.spyOn(window.history, 'back');

  fireEvent.click(link);
  fireEvent.click(screen.getByRole('button', { name: 'Next photograph' }));
  expect(screen.getByRole('dialog', { name: new RegExp(secondPhotograph.caption, 'i') })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close photograph' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(back).not.toHaveBeenCalled();

  push.mockRestore();
  replace.mockRestore();
  await pause(1200);
  // The entry was never written, so no late write reopens the viewer.
  expect(window.location.hash).toBe('');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('a step requested after the viewer closed (a swipe still settling) cannot reopen it', async () => {
  const ordered = sortPhotographs(photographs);
  render(<App />);
  fireEvent.click(await screen.findByRole('link', { name: `Open photograph: ${ordered[0].caption}` }));
  // The viewer's onNavigate, captured as a settle timer would hold it.
  const next = screen.getByRole('button', { name: 'Next photograph' });
  const writes = countWrites();
  fireEvent.click(screen.getByRole('button', { name: 'Close photograph' }));
  fireEvent.click(next);
  await waitFor(() => expect(window.location.hash).toBe(''));
  await pause(300);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(writes).toEqual([]);
});

test('thirty open and close sessions add one entry and leave the page unlocked', async () => {
  const ordered = sortPhotographs(photographs);
  render(<App />);
  await screen.findAllByRole('link', { name: /^Open photograph:/ });
  // Earlier tests may have left Forward entries; the first session's push drops them.
  let entries;
  for (let session = 0; session < 30; session += 1) {
    fireEvent.click(screen.getByRole('link', { name: `Open photograph: ${ordered[session % 5].caption}` }));
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(window.location.hash).toBe(''));
    entries ??= window.history.length;
  }
  expect(window.history.length).toBe(entries);
  expect(document.querySelector('.photography-page')).not.toHaveAttribute('inert');
  await waitFor(() => expect(document.documentElement).not.toHaveClass('overlay-open'));
  expect(document.body.style.position).toBe('');
}, 30000);
