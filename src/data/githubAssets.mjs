// Project screenshots are served straight from each project's public GitHub
// repository through jsDelivr's GitHub endpoint, pinned to a full commit SHA.
// A pinned URL is immutable (jsDelivr answers with a one-year `immutable`
// Cache-Control), so a deploy always shows exactly the images it was built
// against. Branch URLs such as @main are cached for days at unpredictable
// edges and can change underneath a deploy, so they are rejected here.
// See docs/project-assets.md for the rationale and docs/PROJECT_MAINTENANCE.md
// for the workflow.

export const ASSET_HOST = 'cdn.jsdelivr.net';

// One pin per public repository. `npm run assets:refresh` bumps these SHAs after
// checking that every referenced image exists at the new commit; edit by hand
// only to add a repository. Each pin stays on one line so the script can update
// a single `commit` value without touching anything else.
export const repositories = {
  ordixa: { owner: 'quangshuynh', repo: 'ordixa', commit: '04f38a2df7bb6da6cb86ee5e241c5313b8813b00' },
  flipper: { owner: 'quangshuynh', repo: 'flipper', commit: '2dfa4271ec1f116a910aeb995d0ed7fdc2a13ff1' },
  gitprofilelens: { owner: 'quangshuynh', repo: 'gitprofilelens', commit: '820a2b6dc40d910f159d85457c87d189587fbb0d' },
  scribekit: { owner: 'quangshuynh', repo: 'scribekit', commit: '3e49acec60e0d35ca25f47fd65437fe0f0f9e2cc' },
  puzzlepress: { owner: 'quangshuynh', repo: 'puzzlepress', commit: 'e9b8a72a27198248abebcf36f09ecd96ff30058a' },
  dashpilot: { owner: 'quangshuynh', repo: 'dashpilot', commit: 'f2e372aa9ed539ac170437f4f8dac97e3400709c' },
  casenotes: { owner: 'quangshuynh', repo: 'casenotes', commit: '46a3f991ad19496b453d3b5c08c4ec4177abf01f' },
  'repo-radar': { owner: 'quangshuynh', repo: 'repo-radar', commit: '3abf290cf33e27aa1d2651591ce5f9185c6a1750' },
  chessed: { owner: 'quangshuynh', repo: 'chessed', commit: 'a2c1704bbaf77a9d1b9b95e3e7dc3a0d30e7ce11' },
  inboxsweep: { owner: 'quangshuynh', repo: 'inboxsweep', commit: 'a2429fb1d23eb3b06a8dd9e5c65ee30952ba292f' },
  carebridge: { owner: 'quangshuynh', repo: 'carebridge', commit: 'b1a9c140c2181ae617ca60ef3b68a488cb62ba7f' },
  homemade: { owner: 'quangshuynh', repo: 'homemade', commit: 'f8a8cc1a66bef923c3277040aa4f5546700aaa78' },
  'mover-git': { owner: 'quangshuynh', repo: 'mover-git', commit: 'cee70f926784ee8f3b247f2c971a10f42dfdf917' },
  'hymical-forms': { owner: 'hymical', repo: 'forms', commit: '4384419ce903528644d27fa41a8b90245ee04ecd' },
  transcriber: { owner: 'quangshuynh', repo: 'transcriber', commit: 'c8404bf865c0c547116eeaf7a7863ff4284d4275' },
  mediagrab: { owner: 'quangshuynh', repo: 'mediagrab', commit: '5f88a55f6a4bf06f7742314c234b7dd2cd144ef3' },
};

const COMMIT = /^[0-9a-f]{40}$/;
const IMAGE_PATH = /^(?!\/)(?!.*\.\.)[\w./-]+\.(png|jpe?g|webp|avif|gif|svg)$/i;

/**
 * builds a commit-pinned jsDelivr URL for a file in a registered repository
 * :param key: key in `repositories`
 * :param path: repository-relative image path, e.g. docs/images/logo.png
 * :returns: https://cdn.jsdelivr.net/gh/OWNER/REPO@SHA/PATH
 */
export function githubAsset(key, path) {
  const pin = repositories[key];
  if (!pin) throw new Error(`Unknown asset repository: ${key}`);
  return pinnedAssetUrl(pin, path, key);
}

/**
 * builds a commit-pinned jsDelivr URL from an explicit pin
 * :param pin: { owner, repo, commit }
 * :param path: repository-relative image path
 * :param label: name used in error messages
 * :returns: https://cdn.jsdelivr.net/gh/OWNER/REPO@SHA/PATH
 */
export function pinnedAssetUrl(pin, path, label = `${pin.owner}/${pin.repo}`) {
  if (!COMMIT.test(pin.commit)) throw new Error(`${label} must be pinned to a full 40-character commit SHA`);
  if (!IMAGE_PATH.test(path)) throw new Error(`Not a repository-relative image path: ${path}`);
  return `https://${ASSET_HOST}/gh/${pin.owner}/${pin.repo}@${pin.commit}/${path}`;
}

/**
 * checks that a URL is a commit-pinned jsDelivr GitHub image URL
 * :param url: candidate URL
 * :returns: true when the URL could have come from githubAsset
 */
export function isPinnedGithubAsset(url) {
  return parsePinnedGithubAsset(url) !== null;
}

/**
 * splits a commit-pinned jsDelivr GitHub image URL into its parts
 * :param url: candidate URL
 * :returns: { owner, repo, commit, path }, or null when the URL is not pinned
 */
export function parsePinnedGithubAsset(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const match = parsed.pathname.match(/^\/gh\/([\w.-]+)\/([\w.-]+)@([^/]+)\/(.+)$/);
  if (parsed.protocol !== 'https:' || parsed.host !== ASSET_HOST || parsed.search || parsed.hash || !match) return null;
  const [, owner, repo, commit, path] = match;
  return COMMIT.test(commit) && IMAGE_PATH.test(path) ? { owner, repo, commit, path } : null;
}
