export type RegistryAuthStatus = 'signed-in' | 'signed-out' | 'unknown';

export type RegistryAuthStep = 'gcloud-login' | 'artifact-auth';

export interface RegistryAuthDetails {
  registry: RegistryAuthStatus;
  gcloud: { installed: boolean; account?: string };
}

export interface RegistryStepResult {
  ok: boolean;
  /** The tail of the command's output, for the person to read. */
  output: string;
}
