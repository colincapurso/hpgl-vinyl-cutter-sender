# puma-usb

Small utilities to talk to a GCC Puma II vinyl cutter over USB.

Quick start
1. Install dependencies:

```bash
bun install
```

2. Run the interactive CLI (inspect devices, send HPGL, test cut):

```bash
bun run cli.ts
```

What this repo provides
- `PumaII.ts` — a small exported class with helpers:
	- `listDevices()` / `findVidPid()` — enumerate USB devices
	- `inspect()` — print detailed information about the Puma II device
	- `send(hpgl?: string, config?)` — send HPGL (inserts `R90` after `IN` automatically)
- `cli.ts` — a pretty interactive CLI to inspect, perform a test cut, and send HPGL files from the current directory
- `puma.config.json` — simple configuration file (speed, pressure, stopAfterCut)
- `config.ts` — loader that reads `puma.config.json` and applies defaults

Configuration
Create `puma.config.json` in the project root (the CLI loads it from the current working directory):

```json
{
	"speed": 50,
	"pressure": 60,
	"stopAfterCut": true
}
```

- `speed` and `pressure` are 0-100 values (device-specific interpretation).
- `stopAfterCut` if `false` will try to advance to the end after cutting.

Notes about HPGL commands
- The `PumaII.send()` helper inserts an `R90` command right after the first `IN` command if missing. That ensures the cutter has the correct rotation setting up-front.
- The config injector writes `VS` (velocity) and `PW` (pressure) pseudo-commands as placeholders — adjust those to the exact commands your firmware expects.

Examples
- List devices (non-interactive):

```ts
import { PumaII } from './PumaII';
await new PumaII().listDevices();
```

- Send a file programmatically:

```ts
import { readFileSync } from 'fs';
import { PumaII } from './PumaII';

const hpgl = readFileSync('design.hpgl', 'utf8');
await new PumaII().send(hpgl);
```

Troubleshooting
- If the native `usb` package fails to build on your system, ensure you have libusb and the appropriate build toolchain installed (macOS: Xcode command line tools + libusb via Homebrew).

Want changes?
- I can:
	- update the HPGL config commands to match your device exactly,
	- make the CLI edit/save `puma.config.json` interactively,
	- add a dry-run mode that writes the final HPGL to stdout instead of sending it.
