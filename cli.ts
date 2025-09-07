#!/usr/bin/env bun
import { readdirSync, statSync, readFileSync } from 'fs';
import path from 'path';
import chalk from 'chalk';
import Enquirer from 'enquirer';
import PumaII from './PumaII';
import { loadConfig } from './config';

const p = new PumaII();

function findHpglFiles(dir = process.cwd()): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const e of entries) {
    try {
      const full = path.join(dir, e);
      const s = statSync(full);
      if (s.isFile() && /\.(hpgl|plt|txt)$/i.test(e)) files.push(full);
    } catch { /* ignore */ }
  }
  return files;
}

async function mainMenu() {
  console.clear();
  console.log(chalk.cyan.bold('PumaII CLI — debug & send HPGL'));
  console.log();
  // Show current configuration on startup
  try {
    const cfg = loadConfig();
  console.log(chalk.gray('Current configuration:'));
  console.log(`  ${chalk.bold('speed (0-100)')}: ${cfg.speed}    ${chalk.bold('pressure (0-100)')}: ${cfg.pressure}    ${chalk.bold('stopAfterCut (bool)')}: ${cfg.stopAfterCut}`);
    console.log();
  } catch {
    // ignore
  }
 
  const prompt = new Enquirer.Select({
    name: 'action',
    message: 'Choose an action',
    choices: [
      { name: 'list', message: 'List USB devices (VID/PID)' },
      { name: 'inspect', message: 'Inspect Puma II device' },
  { name: 'test-cut', message: 'Perform a small test cut' },
      { name: 'send-file', message: 'Send HPGL file from current directory' },
      { name: 'send-path', message: 'Send HPGL file by path' },
      { name: 'quit', message: 'Quit' }
    ]
  });

  const r = await prompt.run();
  switch (r) {
    case 'list':
      await p.listDevices();
      break;
    case 'inspect':
      try {
        await p.inspect();
      } catch (e) {
        console.error(chalk.red('Error:'), String((e as any)?.message ?? e));
      }
      break;
    case 'send-file':
      await sendFromCwd();
      break;
    case 'test-cut':
      await testCut();
      break;
    case 'send-path':
      await sendByPath();
      break;
    case 'quit':
      console.log('Bye');
      process.exit(0);
  }

  console.log();
  const again = await new Enquirer.Confirm({ name: 'again', message: 'Back to menu?' }).run();
  if (again) await mainMenu();
}

async function sendFromCwd() {
  const files = findHpglFiles(process.cwd());
  if (files.length === 0) {
    console.log(chalk.yellow('No HPGL files found in current directory.'));
    return;
  }

  const choices = files.map(f => ({ name: f, message: path.basename(f) }));
  const sel = new Enquirer.Select({ name: 'file', message: 'Choose a file to send', choices });
  const picked = await sel.run();

  const confirm = await new Enquirer.Confirm({ name: 'ok', message: `Send ${path.basename(picked)}?` }).run();
  if (!confirm) return;

  const contents = readFileSync(picked, 'utf8');
  try {
    console.log(chalk.green('Sending...'));
    const cfg = loadConfig();
    await p.send(contents, cfg);
    console.log(chalk.green('Done.'));
  } catch (e) {
    console.error(chalk.red('Send failed:'), String((e as any)?.message ?? e));
  }
}

async function sendByPath() {
  const input = await new Enquirer.Select({
    name: 'path',
    message: 'Provide path (or choose recent files)',
    choices: [ { name: 'enter', message: 'Enter path manually' }, ...findHpglFiles(process.cwd()).slice(0,10).map(f => ({ name: f, message: path.basename(f) })) ]
  }).run();

  let chosen = input;
  if (input === 'enter') {
    // quick manual prompt fallback
    const resp = await Enquirer.prompt({ type: 'input', name: 'p', message: 'Path to HPGL file' });
    chosen = resp.p;
  }

  try {
  const contents = readFileSync(chosen, 'utf8');
  const ok = await new Enquirer.Confirm({ name: 'ok', message: `Send ${path.basename(chosen)}?` }).run();
  if (!ok) return;
  const cfg = loadConfig();
  await p.send(contents, cfg);
    console.log(chalk.green('Done.'));
  } catch (e) {
    console.error(chalk.red('Error reading/sending file:'), String((e as any)?.message ?? e));
  }
}

async function testCut() {
  const testHpgl = 'IN;SP1;PU0,0;PD200,0,200,200,0,200,0,0;PU;';
  const ok = await new Enquirer.Confirm({ name: 'ok', message: 'Perform test cut with a small square?' }).run();
  if (!ok) return;
  try {
    const cfg = loadConfig();
    console.log(chalk.green('Sending test cut...'));
    await p.send(testHpgl, cfg);
    console.log(chalk.green('Test cut complete.'));
  } catch (e) {
    console.error(chalk.red('Test cut failed:'), String((e as any)?.message ?? e));
  }
}

mainMenu().catch((e) => { console.error('Fatal:', e); process.exit(1); });
