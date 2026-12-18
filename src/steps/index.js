import { registerStep } from '../engine/registry.js';
import * as code from './code-js.js';
import * as http from './http.js';
import * as aiLoop from './ai-loop.js';
import { gemini, claude, openai } from './ai.js';
import { getPr, comment, listPrs } from './github.js';

export function registerBuiltins() {
  for (const s of [code, http, aiLoop, gemini, claude, openai, getPr, comment, listPrs]) {
    registerStep(s.type, s.execute);
  }
}
