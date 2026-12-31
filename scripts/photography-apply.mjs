// The writing half of publish-photography.mjs: puts a plan's result into the gallery's files.
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { assetReport, serializeCatalog } from './photography-catalog.mjs';
import { listDerivatives, readGeneratedManifest } from './photography-catalog-files.mjs';
import { createDerivatives } from './photography-derivatives.mjs';
import { extractExif, manifestText, normalizeExif } from './photography-exif.mjs';
import { libraryPathsText, mergeManifest } from './photography-plan.mjs';
import { derivativeFilenames } from './photography-utils.mjs';

/**
 * Writes an applied plan: derivatives, manifest, library paths and catalog. Everything is checked
 * before the first write, and the catalog, which says what is still to do, comes last: a run that
 * was refused changed nothing, and one that broke off is finished by running it again.
 * :param result: what applyPlan returned for `plan`
 * :param reviewed: { id: { width, height } } of the renders that were looked at
 * :param target: paths of the gallery's { catalog, manifest, sources, derivatives }
 */
export async function applyRefresh({ plan, library, renders, reviewed, result, target }) {
  const checked = await Promise.all(result.rendered.map(async (id) => {
    const { source } = plan.publish.find((entry) => entry.id === id);
    const metadata = normalizeExif(await extractExif(path.join(library, source)), result.catalog.captureTimeZone);
    const file = path.join(renders, `${id}.jpg`);
    const { width, height } = await sharp(file).metadata();
    if (width !== reviewed[id].width || height !== reviewed[id].height) throw new Error(`${file} is not the render that was reviewed; render it again.`);
    return { record: result.catalog.photographs.find((record) => record.id === id), file, metadata };
  }));

  const entries = await Promise.all(checked.map(async ({ record, file, metadata }) => (
    (await createDerivatives(record, file, target.derivatives, metadata)).entry)));
  for (const id of result.withdrawn) for (const name of Object.values(derivativeFilenames(id))) await rm(path.join(target.derivatives, name), { force: true });
  const manifest = mergeManifest(await readGeneratedManifest(target.manifest), result.catalog, entries);
  await writeFile(target.manifest, manifestText(manifest), 'utf8');
  // Library paths name JPEG and PNG originals only; a RAW source stays in the plan.
  const add = Object.fromEntries(plan.publish?.filter(({ source }) => /\.(jpe?g|png)$/i.test(source)).map(({ id, source }) => [id, source]) ?? []);
  await writeFile(target.sources, libraryPathsText(await readFile(target.sources, 'utf8'), { remove: result.withdrawn, add }), 'utf8');
  await writeFile(target.catalog, serializeCatalog(result.catalog), 'utf8');

  const { errors } = assetReport(result.catalog, manifest, await listDerivatives(target.derivatives));
  if (errors.length) throw new Error(`The gallery is inconsistent:\n${errors.map((error) => `  - ${error}`).join('\n')}`);
}
