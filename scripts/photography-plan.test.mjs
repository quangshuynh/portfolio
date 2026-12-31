// @vitest-environment node
import { applyPlan, libraryPathsText, mergeManifest } from './photography-plan.mjs';

const record = (id, extra) => ({
  id, slug: `${id}-slug`, status: 'published', sourceFilename: `${id}.JPG`, caption: id, alt: `Alt ${id}`,
  shape: 'landscape', category: 'Places', ...extra,
});
const catalog = () => ({
  schemaVersion: 1,
  captureTimeZone: 'America/New_York',
  hero: 'one',
  categories: ['Places', 'Nature'],
  photographs: [
    record('one', { featured: 1, collectionCover: true }),
    record('two', { featured: 2 }),
    record('three', { category: 'Nature', tags: ['Water'] }),
    record('four'),
  ],
});
const fresh = (id, extra) => ({ id, slug: `${id}-slug`, source: `cam/2026-12-01/${id}.JPG`, caption: 'Fresh', alt: 'A fresh photograph.', category: 'Nature', ...extra });
const ids = ({ catalog: { photographs } }) => photographs.map(({ id }) => id);

describe('applyPlan', () => {
  test('withdraws, adds and orders in one step without touching the catalog it was given', () => {
    const before = catalog();
    const result = applyPlan(before, {
      withdraw: { two: 'weaker than one', four: 'soft' },
      publish: [fresh('new')],
      order: ['new', 'three'],
    }, { new: 'portrait' });

    expect(ids(result)).toEqual(['new', 'three', 'one']);
    expect(result).toMatchObject({ withdrawn: ['two', 'four'], added: ['new'], rendered: ['new'] });
    expect(result.catalog.photographs[0]).toEqual({
      id: 'new', slug: 'new-slug', status: 'published', sourceFilename: 'new.JPG', caption: 'Fresh', alt: 'A fresh photograph.', shape: 'portrait', category: 'Nature',
    });
    expect(before).toEqual(catalog());
  });

  test('never writes a private reason, source path or edit into the catalog', () => {
    const { catalog: next } = applyPlan(catalog(), {
      withdraw: { four: 'faces at the left edge' },
      publish: [fresh('new', { edit: { crop: { x: 0, y: 0, width: 1, height: 0.8 } }, watermark: { position: 'top-left' } })],
    }, { new: 'landscape' });

    expect(JSON.stringify(next)).not.toMatch(/faces|2026-12-01|crop|top-left/);
  });

  test('renders a published photograph again without changing its links', () => {
    const plan = { publish: [{ id: 'three', source: 'cam/three.JPG', edit: { crop: { x: 0, y: 0, width: 0.5, height: 1 } } }] };
    const { catalog: next, rendered, added } = applyPlan(catalog(), plan, { three: 'portrait' });

    expect({ rendered, added }).toEqual({ rendered: ['three'], added: [] });
    expect(next.photographs[2]).toEqual(record('three', { category: 'Nature', tags: ['Water'], shape: 'portrait' }));
    expect(() => applyPlan(catalog(), { publish: [{ ...plan.publish[0], slug: 'other' }] }, { three: 'portrait' })).toThrow('keeps its slug');
    expect(() => applyPlan(catalog(), { publish: [{ id: 'three', source: 'cam/another.JPG' }] }, { three: 'portrait' })).toThrow('keeps its source file');
  });

  test('replaces the featured set, the covers and the hero when the plan names them', () => {
    const { catalog: next } = applyPlan(catalog(), { hero: 'four', featured: ['four', 'three'], covers: { Places: 'four', Nature: 'three' } });

    expect(next.hero).toBe('four');
    expect(next.photographs.map(({ featured }) => featured)).toEqual([undefined, undefined, 2, 1]);
    expect(next.photographs.filter(({ collectionCover }) => collectionCover).map(({ id }) => id)).toEqual(['three', 'four']);
  });

  test('keeps the covers of the collections a plan does not name', () => {
    const { catalog: next } = applyPlan(catalog(), { covers: { Nature: 'three' } });

    expect(next.photographs.filter(({ collectionCover }) => collectionCover).map(({ id }) => id)).toEqual(['one', 'three']);
  });

  test('keeps featured ordinals without gaps when a featured photograph is withdrawn', () => {
    const { catalog: next } = applyPlan(catalog(), { withdraw: { one: 'replaced' }, hero: 'two' });

    expect(next.photographs.map(({ id, featured }) => [id, featured])).toEqual([['two', 1], ['three', undefined], ['four', undefined]]);
  });

  test('changes copy, category and tags of a published photograph, and removes tags with an empty list', () => {
    const { catalog: next } = applyPlan(catalog(), { update: { three: { alt: 'Better words.', tags: [] }, four: { category: 'Nature' } } });

    expect(next.photographs[2]).toEqual(record('three', { alt: 'Better words.', category: 'Nature' }));
    expect(next.photographs[3].category).toBe('Nature');
  });

  test('can be applied again after a correction: earlier withdrawals are reported, not refused', () => {
    const plan = { withdraw: { two: 'weaker than one' }, publish: [fresh('new')], order: ['new', 'one'], featured: ['new'] };
    const first = applyPlan(catalog(), plan, { new: 'portrait' });
    const again = applyPlan(first.catalog, { ...plan, publish: [fresh('new', { alt: 'Better words.' })] }, { new: 'landscape' });

    expect(first).toMatchObject({ withdrawn: ['two'], gone: [] });
    expect(again).toMatchObject({ withdrawn: [], gone: ['two'], added: [], rendered: ['new'] });
    expect(ids(again)).toEqual(ids(first));
    expect(again.catalog.photographs[0]).toMatchObject({ alt: 'Better words.', shape: 'landscape', featured: 1 });
  });

  test.each([
    [{ withdrawn: {} }, 'Unknown plan field "withdrawn"'],
    [{ withdraw: { four: '' } }, 'needs a reason'],
    [{ withdraw: { one: 'weak' } }, '"hero" "one" does not name a photograph'],
    [{ publish: [fresh('new', { crop: {} })] }, 'unknown field "crop"'],
    [{ publish: [fresh('new'), fresh('new')] }, 'listed twice'],
    [{ publish: [{ id: 'new', slug: 'new', source: 'a/new.JPG' }] }, 'needs caption, alt, category'],
    [{ publish: [fresh('new', { source: '../new.JPG' })] }, 'inside the archive'],
    [{ order: ['one', 'nine'] }, 'order: "nine" is not published'],
    [{ order: ['one', 'one'] }, 'order: "one" is listed twice'],
    [{ update: { three: { slug: 'x' } } }, 'cannot change "slug"'],
    [{ covers: { Nature: 'one' } }, '"one" is not in Nature'],
  ])('refuses %j', (plan, message) => {
    expect(() => applyPlan(catalog(), plan, { new: 'landscape' })).toThrow(message);
  });

  test('a photograph that is not rendered yet has no shape, so it cannot be published', () => {
    expect(() => applyPlan(catalog(), { publish: [fresh('new')] })).toThrow('"new" is not rendered yet');
  });
});

test('mergeManifest follows the catalog order and drops withdrawn photographs', () => {
  const next = { photographs: [record('new'), record('one'), record('draft', { status: 'draft' })] };

  expect(mergeManifest([{ id: 'one', iso: 100 }, { id: 'two' }], next, [{ id: 'new', iso: 200 }])).toEqual([{ id: 'new', iso: 200 }, { id: 'one', iso: 100 }]);
  expect(() => mergeManifest([], next, [])).toThrow('No derivatives for: new, one');
});

test('libraryPathsText removes and adds entries and leaves the rest of the file alone', () => {
  const text = "// Kept.\r\nexport const photographLibraryPaths = {\r\n  'pier-light': 'a7/DSC1.JPG',\r\n  _DSC0003: 'd3100/_DSC0003.JPG',\r\n  // A note.\r\n  DSC09: 'a7/DSC09.JPG',\r\n};\r\n";

  expect(libraryPathsText(text, { remove: ['pier-light'], add: { DSC10: 'a7/DSC10.JPG', 'new-one': 'a7/it.JPG' } })).toBe(
    "// Kept.\r\nexport const photographLibraryPaths = {\r\n  _DSC0003: 'd3100/_DSC0003.JPG',\r\n  // A note.\r\n  DSC09: 'a7/DSC09.JPG',\r\n  DSC10: 'a7/DSC10.JPG',\r\n  'new-one': 'a7/it.JPG',\r\n};\r\n",
  );
});
