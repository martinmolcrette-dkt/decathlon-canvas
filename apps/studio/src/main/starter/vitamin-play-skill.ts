import { runChildOutput } from '../env/child.js';
import { userEnv } from '../env/shell-env.js';
import { log } from '../log/index.js';

const logger = log('starter');

const REPOSITORY = { owner: 'dktunited', name: 'vitamin-play-ai', expression: 'main:.github/skills/design-system' };
const INSTALL_ROOTS = ['.claude/skills/design-system', '.agents/skills/design-system'] as const;
const CALL_MS = 15_000;

const QUERY = 'query($owner:String!,$name:String!,$expression:String!){repository(owner:$owner,name:$name){object(expression:$expression){'
  + '...on Tree{entries{name type object{...on Blob{text}...on Tree{entries{name type object{...on Blob{text}}}}}}}}}}';

export interface TreeEntry {
  name: string;
  type: string;
  object?: { text?: string | null; entries?: TreeEntry[] } | null;
}

export type Env = Record<string, string | undefined>;
export type Run = (args: readonly string[], env: Env) => Promise<string>;

export const SAFE_NAME = /^(?!\.{1,2}$)[\w.-]+$/;

export function skillFiles(entries: readonly TreeEntry[]): Record<string, string> {
  const found: Record<string, string> = {};
  const walk = (list: readonly TreeEntry[], prefix: string): void => {
    for (const entry of list) {
      if (!SAFE_NAME.test(entry.name)) continue;
      const path = `${prefix}${entry.name}`;
      if (entry.type === 'blob' && typeof entry.object?.text === 'string') found[path] = entry.object.text;
      else if (entry.type === 'tree' && entry.object?.entries) walk(entry.object.entries, `${path}/`);
    }
  };
  walk(entries, '');
  if (found['SKILL.md'] === undefined) return {};
  return Object.fromEntries(INSTALL_ROOTS.flatMap((root) => Object.entries(found).map(([path, text]) => [`${root}/${path}`, text])));
}

export async function treeWith(run: Run, env: Env, repository = REPOSITORY): Promise<TreeEntry[] | undefined> {
  const args = ['api', 'graphql', '-f', `query=${QUERY}`, '-F', `owner=${repository.owner}`, '-F', `name=${repository.name}`, '-F', `expression=${repository.expression}`];
  try {
    const body = JSON.parse(await run(args, env)) as { data?: { repository?: { object?: { entries?: TreeEntry[] } | null } | null } };
    return body.data?.repository?.object?.entries;
  } catch {
    return undefined;
  }
}

// The active gh account may lack access to the Decathlon org while another signed-in account has it.
export async function otherAccountTokens(run: Run, env: Env): Promise<string[]> {
  try {
    const logins = (await run(['auth', 'status', '--hostname', 'github.com', '--json', 'hosts', '--jq', '.hosts["github.com"][] | select(.active | not) | .login'], env))
      .split('\n').map((line) => line.trim()).filter(Boolean);
    const tokens: string[] = [];
    for (const login of logins) {
      const token = (await run(['auth', 'token', '--hostname', 'github.com', '--user', login], env).catch(() => '')).trim();
      if (token) tokens.push(token);
    }
    return tokens;
  } catch {
    return [];
  }
}

export const runGh: Run = async (args, env) => (await runChildOutput('gh', args, { env: env as NodeJS.ProcessEnv, timeout: CALL_MS, windowsHide: true })).stdout;

/** The Vitamin Play design-system skill, as project files; empty when gh cannot read it. */
export async function vitaminPlaySkill(deps: { run?: Run; env?: () => Promise<Env> } = {}): Promise<Record<string, string>> {
  const run = deps.run ?? runGh;
  const env = await (deps.env ?? userEnv)();
  let entries = await treeWith(run, env);
  if (entries === undefined) {
    for (const token of await otherAccountTokens(run, env)) {
      entries = await treeWith(run, { ...env, GH_TOKEN: token });
      if (entries !== undefined) break;
    }
  }
  const files = entries === undefined ? {} : skillFiles(entries);
  if (Object.keys(files).length === 0) logger.warn('vitamin play skill unavailable', { reached: entries !== undefined });
  return files;
}
