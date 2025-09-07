import { readFileSync } from 'fs';
import path from 'path';

export interface PumaConfig {
  speed: number;       // 0-100
  pressure: number;    // 0-100
  stopAfterCut: boolean;
}

const DEFAULT: PumaConfig = {
  speed: 50,
  pressure: 60,
  stopAfterCut: true,
};

export function loadConfig(configPath?: string): PumaConfig {
  const p = configPath ?? path.join(process.cwd(), 'puma.config.json');
  try {
    const raw = readFileSync(p, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PumaConfig>;
    return {
      speed: typeof parsed.speed === 'number' ? parsed.speed : DEFAULT.speed,
      pressure: typeof parsed.pressure === 'number' ? parsed.pressure : DEFAULT.pressure,
      stopAfterCut: typeof parsed.stopAfterCut === 'boolean' ? parsed.stopAfterCut : DEFAULT.stopAfterCut,
    };
  } catch {
    return DEFAULT;
  }
}
