// Prints the part of the changelog that belongs to the version in package.json, for the release page.
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const parts = readFileSync('CHANGELOG.md', 'utf8').split(/^## /m).slice(1);
const mine = parts.find((part) => part.startsWith(`${version},`));
if (!mine) { console.error(`CHANGELOG.md has no part for ${version}.`); process.exit(1); }
console.log(`${mine.split('\n').slice(1).join('\n').trim()}

## Install

\`\`\`bash
npm install -g https://github.com/ChinmayaThakral/planaria/releases/download/v${version}/planaria.tgz
\`\`\``);
