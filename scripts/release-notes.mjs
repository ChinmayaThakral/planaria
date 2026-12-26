// Prints the part of the changelog that belongs to the version in package.json, for the release page.
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const parts = readFileSync('CHANGELOG.md', 'utf8').replaceAll('\r\n', '\n').split(/^## /m).slice(1);
const mine = parts.find((part) => part.startsWith(`${version},`));
if (!mine) { console.error(`CHANGELOG.md has no part for ${version}.`); process.exit(1); }
const text = mine.split('\n').slice(1).join('\n').trim().replace(/(\S)\n {2}(?=\S)/g, '$1 '); // GitHub ends a line there wherever the text does
const files = `https://github.com/ChinmayaThakral/planaria/releases/download/v${version}`;
const link = (name) => `[${name}](${files}/${name})`;
console.log(`${text}

## Install

| Your computer | Download |
|---|---|
| Mac with an Apple chip (M1 or newer) | ${link('Planaria-mac-apple-silicon.dmg')} |
| Mac with an Intel chip | ${link('Planaria-mac-intel.dmg')} |
| Windows | ${link('Planaria-windows-x64.exe')} |
| Windows on Arm | ${link('Planaria-windows-arm64.exe')} |

The app is not signed, so your computer warns you the first time. [What to click then](https://github.com/ChinmayaThakral/planaria#as-an-app).

To try it first, there is a [light version in the browser](https://chinmayathakral.github.io/planaria/app/), with nothing to install.

Or from the terminal, on macOS, Windows or Linux, with Node.js 20.9 or newer:

\`\`\`bash
npm install -g ${files}/planaria.tgz
\`\`\``);
