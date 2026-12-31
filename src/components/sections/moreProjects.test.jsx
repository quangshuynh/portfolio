import { fireEvent, render, screen } from '@testing-library/react';
import { moreProjects } from '../../data/projects.mjs';
import MoreProjects, { COLLAPSED_COUNT } from './moreProjects';

test('expanding moves focus to the first newly shown project; collapsing returns it to the toggle', () => {
  render(<MoreProjects />);
  const toggle = screen.getByRole('button', { name: 'View more projects' });
  expect(screen.getAllByRole('article')).toHaveLength(COLLAPSED_COUNT);

  toggle.focus();
  fireEvent.click(toggle);
  expect(screen.getAllByRole('article')).toHaveLength(moreProjects.length);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 3, name: moreProjects[COLLAPSED_COUNT].name }));

  fireEvent.click(screen.getByRole('button', { name: 'Show fewer projects' }));
  expect(screen.getAllByRole('article')).toHaveLength(COLLAPSED_COUNT);
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'View more projects' }));
});

test('collapsing while focus is inside a project being hidden returns focus to the toggle', () => {
  render(<MoreProjects />);
  fireEvent.click(screen.getByRole('button', { name: 'View more projects' }));
  const last = moreProjects.slice(COLLAPSED_COUNT).findLast((project) => project.links.github);
  const hiddenLink = screen.getByRole('link', { name: `Open ${last.name} repository` });
  hiddenLink.focus();
  // A click that does not move focus first (Safari does not focus buttons on click).
  fireEvent.click(screen.getByRole('button', { name: 'Show fewer projects' }));
  expect(hiddenLink).not.toBeInTheDocument();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'View more projects' }));
});

test('closing the list a link opened brings its button back into view', () => {
  const scrolledTo = vi.fn();
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function scrollIntoView() { scrolledTo(this); };
  window.history.replaceState({}, '', `/#project-${moreProjects.at(-1).slug}`);
  try {
    render(<MoreProjects />);
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer projects' }));

    const toggle = screen.getByRole('button', { name: 'View more projects' });
    expect(scrolledTo.mock.calls).toEqual([[toggle]]);
    expect(document.activeElement).toBe(toggle);
  } finally {
    Element.prototype.scrollIntoView = original;
    window.history.replaceState({}, '', '/');
  }
});

test('each "How it’s built" row is a closed native disclosure with a chevron that names its project', () => {
  const { container } = render(<MoreProjects />);
  const details = container.querySelectorAll('.more-card__detail');
  expect(details).toHaveLength(COLLAPSED_COUNT);
  details.forEach((detail) => {
    const summary = detail.querySelector('summary');
    expect(detail).not.toHaveAttribute('open');
    expect(summary).toHaveTextContent('How it’s built');
    expect(summary.querySelector('svg.more-card__chevron')).toHaveAttribute('aria-hidden', 'true');
    const title = document.getElementById(summary.getAttribute('aria-describedby'));
    expect(title?.tagName).toBe('H3');
    expect(detail.closest('article')).toContainElement(title);
  });
});

test('the chevron rotates when open and the summary row stays a full-width target', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync('src/styles/sections.css', 'utf8');
  expect(css).toMatch(/\.more-card__detail summary \{[^}]*display: flex;[^}]*width: 100%;[^}]*list-style: none;/);
  expect(css).toMatch(/\.more-card__detail summary::-webkit-details-marker \{ display: none; \}/);
  expect(css).toMatch(/\.more-card__detail\[open\] \.more-card__chevron \{ transform: rotate\(180deg\); \}/);
  expect(css).toMatch(/\.more-card__chevron \{[^}]*transition: transform var\(--dur-base\) var\(--ease-out\);/);
});
