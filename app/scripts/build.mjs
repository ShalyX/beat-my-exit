import { parseTape } from '../src/round.js';
import { build } from 'esbuild';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Only local inputs. No CDN, review harness, remote imports or public assets folder.
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const files = [
  ['DM', 500, 'dm-sans'],
  ['DM', 700, 'dm-sans'],
  ['Note', 700, 'caveat'],
  ['Anton', 400, 'anton'],
];
const fonts = await Promise.all(
  files.map(async ([family, weight, name]) => {
    const woff = await readFile(`assets/${name}-${weight}.woff2`);
    return `@font-face{font-family:${family};font-weight:${weight};font-style:normal;font-display:swap;src:url(data:font/woff2;base64,${woff.toString('base64')}) format('woff2')}`;
  }),
);
const notices = await Promise.all(
  [...new Set(files.map((f) => f[2]))].map((n) => readFile(`assets/${n}-OFL.txt`, 'utf8')),
);
const css = await Promise.all(['story', 'stage'].map((name) => readFile(`src/${name}.css`, 'utf8')));
const portraits = await readFile('assets/cast.svg', 'utf8');
const tape = parseTape(await readFile('../noah-replay-2026-12-17.csv', 'utf8'));
// Keep the approved offline story independent from the group server, including when opened via file:.
for (const [target,entry,online] of [['index','main',false],['online','main',true],['groups','friends',true]]) {
const { outputFiles } = await build({
  define: { __STORY_POINTS__: JSON.stringify(tape), __ONLINE__: String(online), __OYA__:JSON.stringify((await readFile("assets/oya.mp3")).toString("base64")) },
  entryPoints: [`src/${entry}.js`],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  charset: 'utf8',
  legalComments: 'none',
});
const script = outputFiles[0].text;
const favicon = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="10" fill="#ffcf37"/><path fill="#191521" d="M13 8h23v7H22v6h11v6H22v6h14v7H13Z"/><path d="M37 10C13 2-9 43 19 40S54 4 27 14" fill="none" stroke="#ed3024" stroke-width="3.6" stroke-linecap="round"/></svg>`,
);
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Beat My Exit</title>
<meta name="theme-color" content="#ffcf37">
<meta name="description" content="You laughed at Timi’s exit. Now it’s your turn. A 30-second game with one chance to sell. No real trades.">
<link rel="icon" href="data:image/svg+xml,${favicon}">
<style>${fonts.join('\n')}\n${css.join('\n')}</style>
</head>
<body>
${portraits}
<main></main><dialog></dialog>
<noscript>This 30-second story needs JavaScript to play.</noscript>
<script>${script}</script>
<!-- Embedded Fontsource fonts. Copyrights and licenses:
${notices.join('\n\n')}
-->
</body></html>\n`;
await mkdir('dist', { recursive: true });
const extras = online ? await readFile('src/friends.css', 'utf8') : '';
const choices = target === 'online' ? await readFile('src/choices.css', 'utf8') : '';
await writeFile(`dist/${target}.html`, online ? html.replace('</style>', `${extras}${choices}</style>`) : html);
console.log(`Built dist/${target}.html`);
}
