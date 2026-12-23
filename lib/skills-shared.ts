// Skill types and helpers shared by the browser and the server.

export interface Skill {
  id: string;
  /** Slash command name: lowercase letters, digits, hyphen and underscore. No spaces, no slash. */
  name: string;
  description: string;
  instructions: string;
  createdAt: number;
  updatedAt: number;
}

/** What a message remembers about the skill it used, so history stays valid after edits. */
export interface MessageSkill {
  name: string;
  description: string;
  instructions: string;
}

export const SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;

export function skillNameError(name: string): string | null {
  if (!name) return 'Give the skill a name, for example "tldr".';
  if (/\s/.test(name)) return 'The skill name cannot have spaces. Use lowercase letters, numbers, - or _.';
  if (name !== name.toLowerCase()) return 'The skill name must be lowercase.';
  if (!SKILL_NAME_PATTERN.test(name)) {
    return 'Use lowercase letters, numbers, - or _ only. Start with a letter or number. Max 32 characters.';
  }
  return null;
}

/** Reads a leading /command from the composer text. Returns null if the text does not start with one. */
export function parseSlashInput(value: string): { command: string; rest: string } | null {
  const match = /^\/([A-Za-z0-9_-]*)(?:\s+([\s\S]*))?$/.exec(value);
  if (!match) return null;
  const command = match[1].toLowerCase();
  const rest = match[2] ?? '';
  if (!command && /\s/.test(value)) return null;
  return { command, rest };
}

export function composeSkillPrompt(skill: MessageSkill, text: string, mode: 'chat' | 'code'): string {
  const body =
    text.trim() ||
    (mode === 'code'
      ? 'Apply these instructions to this workspace. Start by looking at the files you need.'
      : 'Apply these instructions to the conversation so far.');
  return [
    `The user activated the skill "/${skill.name}" for this message.${skill.description ? ` Skill purpose: ${skill.description}.` : ''}`,
    'Follow the skill instructions below when you answer.',
    '<skill_instructions>',
    skill.instructions.trim(),
    '</skill_instructions>',
    '',
    'User message:',
    body,
  ].join('\n');
}
