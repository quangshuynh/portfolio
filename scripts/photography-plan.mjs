// A gallery refresh as one private document: what to withdraw and why, what to publish (source,
// edit, watermark, copy) and the final order. This module is pure; publish-photography.mjs reads
// the plan, renders its photographs and writes the result. Reasons and edits stay in the plan: only
// catalog fields and the archive paths of JPEG originals reach the repository.
//   { withdraw: { id: reason }, publish: [{ id, slug, source, edit, watermark, caption, alt, category, tags }],
//     update: { id: { caption, alt, category, tags } }, order: [id …], featured: [id …], hero, covers: { category: id } }
// Every field is optional. `order` names the photographs that come first; the rest follow as they were.
// A corrected plan can be applied again: photographs it withdrew before are only reported.
import path from 'node:path';
import { assertValidCatalog, publishedRecords } from './photography-catalog.mjs';

const PLAN_FIELDS = ['withdraw', 'publish', 'update', 'order', 'featured', 'hero', 'covers'];
const PUBLISH_FIELDS = ['id', 'slug', 'source', 'edit', 'watermark', 'caption', 'alt', 'category', 'tags'];
const COPY_FIELDS = ['caption', 'alt', 'category', 'tags'];

export class PlanError extends Error {
  constructor(errors) {
    super(`The plan cannot be applied:\n${errors.map((error) => `  - ${error}`).join('\n')}`);
    this.name = 'PlanError';
    this.errors = errors;
  }
}

function withCopy(record, copy) {
  const next = { ...record };
  for (const key of COPY_FIELDS) if (key in copy) next[key] = copy[key];
  if (!next.tags?.length) delete next.tags;
  if (next.category !== record.category) delete next.collectionCover;
  return next;
}

/**
 * Applies a plan to the catalog and checks the result.
 * :param shapes: { id: 'landscape' | 'portrait' } of the rendered photographs in `publish`
 * :returns: { catalog, withdrawn, gone, added, rendered } (a new catalog, and ids; `gone` are ids to
 *   withdraw that are not published: withdrawn before, or mistyped)
 */
export function applyPlan(catalog, plan, shapes = {}) {
  const errors = [];
  const { withdraw = {}, publish = [], update = {}, order = [], featured, covers, hero = catalog.hero } = plan;
  const current = new Map(publishedRecords(catalog).map((record) => [record.id, record]));
  for (const key of Object.keys(plan)) if (!PLAN_FIELDS.includes(key)) errors.push(`Unknown plan field "${key}".`);

  for (const [id, reason] of Object.entries(withdraw)) {
    if (typeof reason !== 'string' || !reason.trim()) errors.push(`withdraw: "${id}" needs a reason.`);
  }

  const entries = new Map();
  for (const entry of publish) {
    const at = `publish "${entry.id}"`;
    const existing = current.get(entry.id);
    for (const key of Object.keys(entry)) if (!PUBLISH_FIELDS.includes(key)) errors.push(`${at}: unknown field "${key}".`);
    if (entries.has(entry.id)) errors.push(`${at}: listed twice.`);
    if (entry.id in withdraw) errors.push(`${at}: also withdrawn.`);
    const source = String(entry.source ?? '');
    if (!source || path.posix.isAbsolute(source) || /^[a-z]:|\\|(^|\/)\.\.(\/|$)/i.test(source)) errors.push(`${at}: "source" must be a path inside the archive.`);
    const missing = existing ? [] : ['slug', 'caption', 'alt', 'category'].filter((key) => !entry[key]);
    if (missing.length) errors.push(`${at}: needs ${missing.join(', ')}.`);
    if (existing && entry.slug && entry.slug !== existing.slug) errors.push(`${at}: a published photograph keeps its slug.`);
    if (existing && path.posix.basename(source) !== existing.sourceFilename) errors.push(`${at}: a published photograph keeps its source file (${existing.sourceFilename}).`);
    if (!shapes[entry.id]) errors.push(`"${entry.id}" is not rendered yet.`);
    entries.set(entry.id, entry);
  }

  const remaining = new Set([...current.keys()].filter((id) => !(id in withdraw)).concat([...entries.keys()]));
  const known = (list, name) => {
    const seen = new Set();
    for (const id of list) {
      if (!remaining.has(id)) errors.push(`${name}: "${id}" is not published.`);
      if (seen.has(id)) errors.push(`${name}: "${id}" is listed twice.`);
      seen.add(id);
    }
  };
  known(order, 'order');
  known(featured ?? [], 'featured');
  known(Object.values(covers ?? {}), 'covers');
  for (const [id, copy] of Object.entries(update)) {
    if (!current.has(id) || id in withdraw) errors.push(`update: "${id}" is not published.`);
    for (const key of Object.keys(copy)) if (!COPY_FIELDS.includes(key)) errors.push(`update "${id}": cannot change "${key}".`);
  }
  if (errors.length) throw new PlanError(errors);

  const records = catalog.photographs.filter(({ id }) => !(id in withdraw)).map((record) => {
    const next = update[record.id] ? withCopy(record, update[record.id]) : record;
    const entry = entries.get(record.id);
    return entry ? { ...withCopy(next, entry), shape: shapes[record.id] } : next;
  });
  const added = publish.filter(({ id }) => !current.has(id)).map((entry) => withCopy({
    id: entry.id, slug: entry.slug, status: 'published', sourceFilename: path.posix.basename(entry.source), shape: shapes[entry.id],
  }, entry));

  const place = new Map(order.map((id, index) => [id, index]));
  const all = [...records, ...added];
  let photographs = [...order.map((id) => all.find((record) => record.id === id)), ...all.filter(({ id }) => !place.has(id))];

  const selection = featured ?? photographs.filter((record) => record.featured).sort((a, b) => a.featured - b.featured).map(({ id }) => id);
  photographs = photographs.map(({ featured: ordinal, collectionCover, ...record }) => {
    const cover = covers?.[record.category] ? covers[record.category] === record.id : collectionCover;
    return { ...record, ...(selection.includes(record.id) ? { featured: selection.indexOf(record.id) + 1 } : {}), ...(cover ? { collectionCover: true } : {}) };
  });
  const misplaced = Object.entries(covers ?? {}).filter(([category, id]) => photographs.find((record) => record.id === id).category !== category);
  if (misplaced.length) throw new PlanError(misplaced.map(([category, id]) => `covers: "${id}" is not in ${category}.`));

  return {
    catalog: assertValidCatalog({ ...catalog, hero, photographs }),
    withdrawn: Object.keys(withdraw).filter((id) => current.has(id)),
    gone: Object.keys(withdraw).filter((id) => !current.has(id)),
    added: added.map(({ id }) => id),
    rendered: publish.map(({ id }) => id),
  };
}

/** The generated manifest for a catalog: known entries, replaced or completed by `entries`, in catalog order. */
export function mergeManifest(manifest, catalog, entries) {
  const byId = new Map([...manifest, ...entries].map((entry) => [entry.id, entry]));
  const ids = publishedRecords(catalog).map(({ id }) => id);
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length) throw new Error(`No derivatives for: ${missing.join(', ')}.`);
  return ids.map((id) => byId.get(id));
}

/** The text of photography-sources.mjs with entries removed and added; everything else is kept. */
export function libraryPathsText(text, { remove = [], add = {} }) {
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const gone = new Set([...remove, ...Object.keys(add)]);
  const lines = text.split(newline).filter((line) => !gone.has(line.match(/^\s+'?([\w-]+)'?: '/)?.[1]));
  const entries = Object.entries(add).map(([id, file]) => `  ${/^[A-Za-z_]\w*$/.test(id) ? id : `'${id}'`}: '${file}',`);
  lines.splice(lines.lastIndexOf('};'), 0, ...entries);
  return lines.join(newline);
}
