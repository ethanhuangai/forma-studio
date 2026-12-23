import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SKILL_NAME_PATTERN, skillNameError, type Skill } from '@/lib/skills-shared';

// Local skills store: data/skills.json

const DATA_DIR = path.join(process.cwd(), 'data');
const SKILLS_FILE = path.join(DATA_DIR, 'skills.json');

export class SkillError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'SkillError';
    this.status = status;
  }
}

function seedSkills(): Skill[] {
  const now = Date.now();
  return [
    {
      id: 'example-tldr',
      name: 'tldr',
      description: 'Short, clear summary of the answer or the conversation',
      instructions:
        'Summarize the content in at most 5 short bullet points, in plain English. Put the single most important point first. Skip filler, examples and repetition.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'example-review',
      name: 'review',
      description: 'Review code for real bugs, then for clarity',
      instructions:
        'Review the code carefully. First list real bugs and risks, most serious first, with a short reason for each. Then list small clarity improvements. Do not rewrite the whole code unless asked. If you find no real bugs, say so plainly.',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

interface SkillsDb {
  skills: Skill[];
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function writeDb(skills: Skill[]): void {
  ensureDataDir();
  const tmp = `${SKILLS_FILE}.tmp`;
  const db: SkillsDb = { skills };
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, SKILLS_FILE);
}

export function readSkills(): Skill[] {
  if (!fs.existsSync(SKILLS_FILE)) {
    const seeded = seedSkills();
    writeDb(seeded);
    return seeded;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(SKILLS_FILE, 'utf8')) as Partial<SkillsDb>;
    if (!raw || !Array.isArray(raw.skills)) return [];
    return raw.skills
      .filter((s): s is Skill => !!s && typeof s.id === 'string' && typeof s.name === 'string')
      .map((s) => ({
        id: s.id,
        name: s.name,
        description: typeof s.description === 'string' ? s.description : '',
        instructions: typeof s.instructions === 'string' ? s.instructions : '',
        createdAt: typeof s.createdAt === 'number' ? s.createdAt : Date.now(),
        updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : Date.now(),
      }));
  } catch {
    return [];
  }
}

function normalizeName(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.trim().replace(/^\//, '').toLowerCase();
}

function validate(input: { name: string; description: string; instructions: string }): void {
  const nameErr = skillNameError(input.name);
  if (nameErr) throw new SkillError(nameErr);
  if (!SKILL_NAME_PATTERN.test(input.name)) throw new SkillError('That skill name is not valid.');
  if (input.description.length > 120) throw new SkillError('Keep the description under 120 characters.');
  if (!input.instructions.trim()) throw new SkillError('Add instructions for the skill.');
  if (input.instructions.length > 20000) throw new SkillError('The instructions are too long. Keep them under 20,000 characters.');
}

export function createSkill(input: { name?: unknown; description?: unknown; instructions?: unknown }): Skill {
  const name = normalizeName(input.name);
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  const instructions = typeof input.instructions === 'string' ? input.instructions.trim() : '';
  validate({ name, description, instructions });

  const skills = readSkills();
  if (skills.some((s) => s.name.toLowerCase() === name)) {
    throw new SkillError(`A skill named "/${name}" already exists. Pick another name.`, 409);
  }
  const now = Date.now();
  const skill: Skill = {
    id: crypto.randomUUID(),
    name,
    description,
    instructions,
    createdAt: now,
    updatedAt: now,
  };
  writeDb([...skills, skill]);
  return skill;
}

export function updateSkill(id: string, input: { name?: unknown; description?: unknown; instructions?: unknown }): Skill {
  const skills = readSkills();
  const index = skills.findIndex((s) => s.id === id);
  if (index < 0) throw new SkillError('That skill was not found.', 404);
  const current = skills[index];

  const name = input.name === undefined ? current.name : normalizeName(input.name);
  const description = typeof input.description === 'string' ? input.description.trim() : current.description;
  const instructions = typeof input.instructions === 'string' ? input.instructions.trim() : current.instructions;
  validate({ name, description, instructions });

  if (skills.some((s) => s.id !== id && s.name.toLowerCase() === name)) {
    throw new SkillError(`A skill named "/${name}" already exists. Pick another name.`, 409);
  }
  const next: Skill = { ...current, name, description, instructions, updatedAt: Date.now() };
  const copy = [...skills];
  copy[index] = next;
  writeDb(copy);
  return next;
}

export function deleteSkill(id: string): boolean {
  const skills = readSkills();
  const next = skills.filter((s) => s.id !== id);
  if (next.length === skills.length) return false;
  writeDb(next);
  return true;
}
