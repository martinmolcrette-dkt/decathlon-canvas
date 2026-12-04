export interface SdlcSkill {
  name: string;
  description: string;
}

export interface SdlcStatus {
  installed: boolean;
  /** The team's overrides sit in `_bmad/custom/`. */
  customized: boolean;
  skills: SdlcSkill[];
}

export interface SdlcInstallResult {
  ok: boolean;
  /** The tail of the installer's output, for the person to read. */
  output: string;
}
