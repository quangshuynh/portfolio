import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HomeLightboxProvider } from '../utilities/homeLightbox';
import { isPinnedGithubAsset, pinnedAssetUrl } from '../../data/githubAssets.mjs';
import { featuredProjects, projects } from '../../data/projects.mjs';
import FeaturedProjects from './featuredProjects';
import MoreProjects, { ProjectLinks } from './moreProjects';
import { imageSource, ProjectGallery, ProjectScreenshot, ProjectVisual, SLOW_VIDEO_MS, videoPoster, videoSource } from './projectMedia';

const project = (slug) => projects.find((entry) => entry.slug === slug);
const withLightbox = (ui) => render(<HomeLightboxProvider>{ui}</HomeLightboxProvider>);
const remoteImages = () => document.querySelectorAll('img[src*="cdn.jsdelivr.net"]');

// Independent of src/data/projects.mjs, so replacing a real screenshot never
// touches these expectations. Every capture has a different size, which would
// expose a gallery that showed the wrong entry or swapped width and height.
const fixturePin = { owner: 'example', repo: 'fixture', commit: 'c'.repeat(40) };
const fixture = {
  slug: 'fixture',
  name: 'Fixture',
  featured: true,
  logo: { file: 'flipper-logo', width: 780, height: 780, alt: 'Fixture logo' },
  screenshots: [
    { src: pinnedAssetUrl(fixturePin, 'docs/images/one.png'), width: 1200, height: 750, label: 'One', alt: 'First fixture screen', caption: 'Fixture one' },
    { src: pinnedAssetUrl(fixturePin, 'docs/images/two.png'), width: 2880, height: 1800, label: 'Two', alt: 'Second fixture screen', caption: 'Fixture two' },
    { src: pinnedAssetUrl(fixturePin, 'docs/images/three.png'), width: 900, height: 1600, label: 'Three', alt: 'Third fixture screen', caption: 'Fixture three' },
  ],
};

describe('gallery (fixture data)', () => {
  test('opens on the first screenshot, never the logo, and requests no other screenshot', () => {
    withLightbox(<ProjectGallery project={fixture} />);
    const group = screen.getByRole('group', { name: 'Fixture gallery' });
    expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual(['One', 'Two', 'Three']);
    expect(within(group).getByRole('button', { name: 'One' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('img', { name: 'Fixture logo' })).not.toBeInTheDocument();
    expect(remoteImages()).toHaveLength(1);
    expect(remoteImages()[0].getAttribute('src')).toMatch(/\/docs\/images\/one\.png$/);
    expect(remoteImages()[0]).toHaveAttribute('loading', 'lazy');
  });

  test('each tab shows its own screenshot at its own intrinsic size, one image at a time', () => {
    withLightbox(<ProjectGallery project={fixture} />);
    const group = screen.getByRole('group', { name: 'Fixture gallery' });
    const expected = [
      ['One', 'docs/images/one.png', '1200', '750'],
      ['Two', 'docs/images/two.png', '2880', '1800'],
      ['Three', 'docs/images/three.png', '900', '1600'],
    ];
    for (const [label, path, width, height] of expected) {
      fireEvent.click(within(group).getByRole('button', { name: label }));
      expect(within(group).getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
      expect(within(group).getAllByRole('button').filter((button) => button.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
      const [shot] = remoteImages();
      expect(remoteImages()).toHaveLength(1);
      expect(shot.getAttribute('src')).toMatch(new RegExp(`/${path}$`));
      // Intrinsic size reserves the box before the lazy image arrives.
      expect(shot).toHaveAttribute('width', width);
      expect(shot).toHaveAttribute('height', height);
      expect(shot).toHaveAttribute('loading', 'lazy');
      expect(shot).toHaveAttribute('decoding', 'async');
    }
  });

  test('tabs are reachable and operable from the keyboard', () => {
    withLightbox(<ProjectGallery project={fixture} />);
    // The open screenshot (an image-viewer trigger), then the tabs.
    userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open image: Fixture one' }));
    userEvent.tab();
    userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Two' }));
    userEvent.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Two' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('img', { name: 'Second fixture screen' })).toBeInTheDocument();

    userEvent.tab({ shift: true });
    userEvent.keyboard(' ');
    expect(screen.getByRole('button', { name: 'One' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('img', { name: 'First fixture screen' })).toBeInTheDocument();
  });

  test('the enlarged view browses the whole screenshot set with the keyboard, wrapping at both ends', () => {
    withLightbox(<ProjectGallery project={fixture} />);
    fireEvent.click(screen.getByRole('button', { name: 'Two' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open image: Fixture two' }));

    const dialog = screen.getByRole('dialog', { name: 'Image viewer: Fixture two' });
    expect(within(dialog).getByText('2 of 3')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(within(dialog).getByRole('img', { name: 'Third fixture screen' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(within(dialog).getByText('1 of 3')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(within(dialog).getByText('3 of 3')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('a screenshot that fails to load becomes a labelled placeholder, not a broken button', () => {
    withLightbox(<ProjectGallery project={fixture} />);
    fireEvent.click(screen.getByRole('button', { name: 'One' }));
    fireEvent.error(screen.getByRole('img', { name: 'First fixture screen' }));

    const placeholder = screen.getByRole('img', { name: 'First fixture screen' });
    expect(placeholder.tagName).toBe('DIV');
    expect(placeholder).toHaveTextContent('Preview unavailable');
    expect(screen.queryByRole('button', { name: /Open image/ })).not.toBeInTheDocument();
    // The other tabs still work.
    fireEvent.click(screen.getByRole('button', { name: 'Three' }));
    expect(screen.getByRole('button', { name: 'Open image: Fixture three' })).toBeInTheDocument();
  });

  test('the image viewer explains a failed full-size image and still browses on', () => {
    withLightbox(<ProjectScreenshot project={fixture} index={0} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open image: Fixture one' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.error(within(dialog).getByRole('img', { name: 'First fixture screen' }));
    expect(within(dialog).getByRole('status')).toHaveTextContent('This image could not be loaded.');
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(within(dialog).getByRole('img', { name: 'Second fixture screen' })).toBeInTheDocument();
  });

  test('a single screenshot shows alone; with no screenshots, the logo', () => {
    const { unmount } = withLightbox(<ProjectVisual project={{ ...fixture, screenshots: fixture.screenshots.slice(0, 1) }} />);
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'First fixture screen' })).toHaveAttribute('width', '1200');
    unmount();

    withLightbox(<ProjectVisual project={{ ...fixture, screenshots: undefined }} />);
    expect(screen.getByRole('img', { name: 'Fixture logo' })).toBeInTheDocument();
    expect(remoteImages()).toHaveLength(0);
  });
});

describe('gallery (real project data)', () => {
  test('rendered DashPilot dimensions come from its metadata', () => {
    const dashpilot = project('dashpilot');
    withLightbox(<ProjectGallery project={dashpilot} />);
    const group = screen.getByRole('group', { name: 'DashPilot gallery' });
    fireEvent.click(within(group).getByRole('button', { name: dashpilot.screenshots[1].label }));
    const shot = screen.getByRole('img', { name: dashpilot.screenshots[1].alt });
    expect(shot).toHaveAttribute('src', dashpilot.screenshots[1].src);
    expect(shot).toHaveAttribute('width', String(dashpilot.screenshots[1].width));
    expect(shot).toHaveAttribute('height', String(dashpilot.screenshots[1].height));
  });

  const galleries = featuredProjects.filter((entry) => entry.video || entry.screenshots?.length > 1);

  test.each(galleries.map((entry) => [entry.name, entry]))('every %s tab renders its screenshot at its recorded size', (_, entry) => {
    withLightbox(<ProjectGallery project={entry} />);
    const group = screen.getByRole('group', { name: `${entry.name} gallery` });
    expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual([
      ...(entry.video ? ['Video'] : []), ...entry.screenshots.map((shot) => shot.label),
    ]);
    entry.screenshots.forEach((shot) => {
      expect(Number.isInteger(shot.width) && shot.width > 0, `${shot.label} width`).toBe(true);
      expect(Number.isInteger(shot.height) && shot.height > 0, `${shot.label} height`).toBe(true);
      // Public repositories: pinned CDN URLs; local captures: bundled derivatives.
      if (shot.src) expect(isPinnedGithubAsset(shot.src), shot.src).toBe(true);
      else expect(imageSource(shot), shot.local).toBeTruthy();
      fireEvent.click(within(group).getByRole('button', { name: shot.label }));
      const image = screen.getByRole('img', { name: shot.alt });
      expect(image).toHaveAttribute('src', imageSource(shot));
      expect(image).toHaveAttribute('width', String(shot.width));
      expect(image).toHaveAttribute('height', String(shot.height));
      expect(image).toHaveAttribute('loading', 'lazy');
    });
  });
});

describe('project video (fixture data)', () => {
  // `file` names a real bundled MP4 (the components resolve it through the
  // build), but every other field is fixture data.
  const videoFixture = {
    ...fixture,
    video: {
      file: 'ordixa-launch',
      source: 'https://github.com/example/fixture/releases/download/v1.0.0/launch.mp4',
      page: 'https://github.com/example/fixture/releases/tag/v1.0.0',
      poster: pinnedAssetUrl(fixturePin, 'docs/media/poster.jpg'),
      width: 1920,
      height: 1080,
      duration: 83,
      title: 'Fixture launch video',
      caption: 'Fixture caption',
    },
  };
  const mediaQuery = (reduce) => vi.fn().mockImplementation((query) => ({ matches: reduce && query.includes('reduce'), media: query }));
  const pressPlay = () => fireEvent.click(screen.getByRole('button', { name: /^Play Fixture launch video/ }));
  const failWith = (video, code) => {
    Object.defineProperty(video, 'error', { configurable: true, value: { code } });
    fireEvent.error(video);
  };
  let play;
  let matchMedia;

  beforeEach(() => {
    play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    matchMedia = window.matchMedia;
    window.matchMedia = mediaQuery(false);
  });
  afterEach(() => {
    play.mockRestore();
    window.matchMedia = matchMedia;
    vi.useRealTimers();
  });

  test('opens on the video tab, showing only a lazy same-origin poster: no video element, no video request', () => {
    withLightbox(<ProjectGallery project={videoFixture} />);
    const group = screen.getByRole('group', { name: 'Fixture gallery' });
    expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual(['Video', 'One', 'Two', 'Three']);
    expect(within(group).getByRole('button', { name: 'Video' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('video')).toBeNull();

    const play = screen.getByRole('button', { name: 'Play Fixture launch video (1:23, with sound)' });
    const poster = play.querySelector('img');
    // The site's own 1280px derivative, not the full-size repository original.
    expect(poster).toHaveAttribute('src', videoPoster(videoFixture.video));
    expect(poster.getAttribute('src')).toMatch(/^\/.*ordixa-launch-poster.*\.webp$/);
    expect(poster).toHaveAttribute('loading', 'lazy');
    // Intrinsic size reserves the 16:9 box before the poster arrives.
    expect(poster).toHaveAttribute('width', '1920');
    expect(poster).toHaveAttribute('height', '1080');
    expect(play.parentElement).toHaveStyle({ aspectRatio: '1920 / 1080' });
    // The release page is always one link away, even before playing.
    expect(screen.getByRole('link', { name: 'Open Fixture launch video on GitHub' })).toHaveAttribute('href', videoFixture.video.page);
  });

  test('pressing play mounts an inline, metadata-only player for the same-origin file, focuses it, and starts it', () => {
    withLightbox(<ProjectGallery project={videoFixture} />);
    pressPlay();

    const video = document.querySelector('video');
    expect(video).toHaveAttribute('src', videoSource(videoFixture.video));
    // Served by the site itself, never a GitHub release redirect.
    expect(video.getAttribute('src')).toMatch(/^\/.*ordixa-launch.*\.mp4$/);
    expect(video).toHaveAttribute('poster', videoPoster(videoFixture.video));
    expect(video).toHaveAttribute('controls');
    expect(video).toHaveAttribute('playsinline');
    expect(video).toHaveAttribute('preload', 'metadata');
    expect(video).toHaveAttribute('width', '1920');
    // Never autoplays on its own; sound starts only from the visitor's press.
    expect(video).not.toHaveAttribute('autoplay');
    expect(video).not.toHaveAttribute('muted');
    expect(video).toHaveAccessibleName('Fixture launch video');
    expect(document.activeElement).toBe(video);
    expect(play).toHaveBeenCalledTimes(1);
  });

  test('with reduced motion the player loads paused and waits for its own controls', () => {
    window.matchMedia = mediaQuery(true);
    withLightbox(<ProjectGallery project={videoFixture} />);
    pressPlay();
    expect(document.querySelector('video')).toHaveAttribute('controls');
    expect(play).not.toHaveBeenCalled();
  });

  test('a failed load says why and offers a retry and the file itself', () => {
    withLightbox(<ProjectGallery project={videoFixture} />);
    pressPlay();
    const first = document.querySelector('video');
    failWith(first, 2);

    expect(document.querySelector('video')).toBeNull();
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('The video stopped loading because of a network problem.');
    expect(within(status).getByRole('link', { name: /Open the video file/ })).toHaveAttribute('href', videoSource(videoFixture.video));
    // Focus was on the player, so it moves to the retry instead of the page.
    const retry = within(status).getByRole('button', { name: 'Try again' });
    expect(document.activeElement).toBe(retry);

    fireEvent.click(retry);
    const second = document.querySelector('video');
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    expect(play).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('an unsupported file is named as such', () => {
    withLightbox(<ProjectGallery project={videoFixture} />);
    pressPlay();
    failWith(document.querySelector('video'), 4);
    expect(screen.getByRole('status')).toHaveTextContent('This browser could not load the video file.');
  });

  test('a refused play() keeps the player and says to press its play control', async () => {
    play.mockRejectedValue(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
    withLightbox(<ProjectGallery project={videoFixture} />);
    pressPlay();
    expect(await screen.findByRole('status')).toHaveTextContent('Playback did not start. Press play on the video.');
    const video = document.querySelector('video');
    expect(video).toHaveAttribute('controls');
    fireEvent.playing(video);
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('an interrupted play() (retry or tab switch) shows nothing', async () => {
    play.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    withLightbox(<ProjectGallery project={videoFixture} />);
    pressPlay();
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.queryByRole('status')).toBeNull();
    expect(document.querySelector('video')).not.toBeNull();
  });

  // jsdom does not play media: give the element a clock the test controls.
  const playingClock = (video) => {
    const clock = { time: 0 };
    Object.defineProperty(video, 'paused', { configurable: true, get: () => false });
    Object.defineProperty(video, 'currentTime', { configurable: true, get: () => clock.time });
    fireEvent.play(video);
    return clock;
  };

  test('playback whose clock stops offers a retry and the file without stopping it', () => {
    vi.useFakeTimers();
    withLightbox(<ProjectGallery project={videoFixture} />);
    pressPlay();
    const video = document.querySelector('video');
    const clock = playingClock(video);
    // Moving time is never slow, however long it plays.
    for (let second = 1; second <= 20; second += 1) {
      clock.time = second / 2;
      act(() => vi.advanceTimersByTime(1000));
    }
    expect(screen.queryByRole('status')).toBeNull();

    // Then the data stops arriving (with or without a 'waiting' event).
    act(() => vi.advanceTimersByTime(SLOW_VIDEO_MS - 1000));
    expect(screen.queryByRole('status')).toBeNull();
    act(() => vi.advanceTimersByTime(1000));
    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent('The video is slow to load on this connection.');
    expect(within(notice).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(within(notice).getByRole('link', { name: /Open the video file/ })).toHaveAttribute('href', videoSource(videoFixture.video));
    expect(document.querySelector('video')).toBe(video);

    // The note goes as soon as the clock moves again.
    clock.time += 0.5;
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('pausing a stalled video takes the slow-load note away', () => {
    vi.useFakeTimers();
    withLightbox(<ProjectGallery project={videoFixture} />);
    pressPlay();
    const video = document.querySelector('video');
    playingClock(video);
    act(() => vi.advanceTimersByTime(SLOW_VIDEO_MS + 1000));
    expect(screen.getByRole('status')).toHaveTextContent('slow to load');
    fireEvent.pause(video);
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('a paused player is idle, never slow', () => {
    vi.useFakeTimers();
    window.matchMedia = mediaQuery(true);
    withLightbox(<ProjectGallery project={videoFixture} />);
    pressPlay();
    // jsdom's media element stays paused, as a reduced-motion player does.
    fireEvent.play(document.querySelector('video'));
    act(() => vi.advanceTimersByTime(SLOW_VIDEO_MS * 2));
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('switching tabs stops the video, and other tabs keep working', () => {
    withLightbox(<ProjectGallery project={videoFixture} />);
    fireEvent.click(screen.getByRole('button', { name: /^Play Fixture launch video/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Two' }));
    expect(document.querySelector('video')).toBeNull();
    expect(screen.getByRole('img', { name: 'Second fixture screen' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Video' }));
    expect(screen.getByRole('button', { name: /^Play Fixture launch video/ })).toBeInTheDocument();
  });
});

test('the Ordixa case file leads with its launch video, release link, and honest status', () => {
  withLightbox(<FeaturedProjects />);
  const card = screen.getByRole('heading', { level: 3, name: 'Ordixa' }).closest('article');
  const ordixa = project('ordixa');
  expect(card).toHaveAttribute('id', 'project-ordixa');
  expect(within(card).getByRole('button', { name: 'Play Ordixa v2.0.0 launch video (0:23, with sound)' })).toBeInTheDocument();
  expect(card.querySelector('video')).toBeNull();
  // The video and its poster are this site's own files.
  expect(videoSource(ordixa.video)).toMatch(/^\/.*ordixa-launch.*\.mp4$/);
  expect(within(card).getByRole('button', { name: /^Play Ordixa/ }).querySelector('img').getAttribute('src')).toMatch(/^\/.*ordixa-launch-poster.*\.webp$/);
  expect(card).toHaveTextContent(/fictional demo data/);
  expect(within(card).getByRole('link', { name: 'View Ordixa code' })).toHaveAttribute('href', 'https://github.com/quangshuynh/ordixa');
  expect(within(card).getByRole('link', { name: 'Open Ordixa release notes' })).toHaveAttribute('href', ordixa.links.release);
  expect(within(card).queryByRole('link', { name: /live demo/i })).not.toBeInTheDocument();
  expect(within(card).getByRole('list', { name: 'Ordixa technologies' })).toHaveTextContent(/Python.*pandas.*openpyxl/);
});

test('More projects points to older and archived work on GitHub without listing it', () => {
  withLightbox(<MoreProjects />);
  expect(screen.getByRole('link', { name: /GitHub/ })).toHaveAttribute('href', 'https://github.com/quangshuynh?tab=repositories');
  expect(screen.queryByRole('heading', { name: 'Repo Radar' })).not.toBeInTheDocument();
});

test('every rendered external link opens safely in a new tab', () => {
  withLightbox(<><FeaturedProjects /><MoreProjects /></>);
  fireEvent.click(screen.getByRole('button', { name: 'View more projects' }));
  const external = screen.getAllByRole('link').filter((link) => link.getAttribute('href').startsWith('http'));
  // Every project except a link-less private one has a repository or live link.
  expect(external.length).toBeGreaterThanOrEqual(projects.filter((entry) => !entry.hidden && (entry.links.github || entry.links.live)).length);
  external.forEach((link) => {
    expect(link.getAttribute('href')).toMatch(/^https:\/\//);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noreferrer'));
  });
});

test('a private project without links says so instead of leaving an empty action row', () => {
  render(<ProjectLinks project={{ name: 'Fixture', private: true, links: {} }} />);
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  expect(screen.getByText('Private repository')).toBeInTheDocument();
});

test('private projects never link their repository', () => {
  withLightbox(<><FeaturedProjects /><MoreProjects /></>);
  fireEvent.click(screen.getByRole('button', { name: 'View more projects' }));
  const storefront = screen.getByRole('heading', { level: 3, name: '585Dashcam585' }).closest('article');
  expect(within(storefront).getAllByRole('link').map((link) => link.getAttribute('href')).filter((href) => href.includes('github.com'))).toEqual([]);
  expect(document.body.innerHTML).not.toMatch(/github\.com\/quangshuynh\/(devpulse|585dashcam585|585photo585|autosexplained)/i);
  const autos = screen.getByRole('heading', { level: 3, name: 'Autos Explained' }).closest('article');
  expect(within(autos).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['https://www.youtube.com/@AutosExplained']);
});

test('More projects filter by category without losing a project', () => {
  withLightbox(<MoreProjects />);
  const filters = screen.getByRole('group', { name: 'Filter projects by category' });
  expect(within(filters).getByRole('button', { name: /^All/ })).toHaveAttribute('aria-pressed', 'true');
  const more = projects.filter((entry) => !entry.featured && !entry.hidden);
  let total = 0;
  for (const category of [...new Set(more.map((entry) => entry.category))]) {
    fireEvent.click(within(filters).getAllByRole('button').find((button) => button.textContent.startsWith(category)));
    const expected = more.filter((entry) => entry.category === category).map((entry) => entry.name);
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(expected);
    // A category shows whole, so the collapse toggle steps aside.
    expect(screen.queryByRole('button', { name: 'View more projects' })).not.toBeInTheDocument();
    total += expected.length;
  }
  expect(total).toBe(more.length);
  fireEvent.click(within(filters).getByRole('button', { name: /^All/ }));
  expect(screen.getByRole('button', { name: 'View more projects' })).toBeInTheDocument();
});
