import { userEnv } from '../env/shell-env.js';
import { log } from '../log/index.js';
import { SAFE_NAME, otherAccountTokens, runGh, treeWith, type Env, type Run } from '../starter/vitamin-play-skill.js';

const logger = log('sdlc');

const REPOSITORY = { owner: 'dktunited', name: 'ai-augmented-sdlc-customizations-bmad', expression: 'HEAD:' };
const WANTED = /\.(toml|json)$/;

/** The team's overrides at the repository root, keyed by file name; empty when gh cannot read them. */
export async function sdlcCustomizations(deps: { run?: Run; env?: () => Promise<Env> } = {}): Promise<Record<string, string>> {
  const run = deps.run ?? runGh;
  const env = await (deps.env ?? userEnv)();
  let entries = await treeWith(run, env, REPOSITORY);
  if (entries === undefined) {
    for (const token of await otherAccountTokens(run, env)) {
      entries = await treeWith(run, { ...env, GH_TOKEN: token }, REPOSITORY);
      if (entries !== undefined) break;
    }
  }
  const files: Record<string, string> = {};
  for (const entry of entries ?? []) {
    if (entry.type === 'blob' && SAFE_NAME.test(entry.name) && WANTED.test(entry.name) && typeof entry.object?.text === 'string') files[entry.name] = entry.object.text;
  }
  if (files['config.toml'] === undefined) logger.warn('sdlc customizations unavailable', { reached: entries !== undefined });
  return files['config.toml'] === undefined ? {} : files;
}
