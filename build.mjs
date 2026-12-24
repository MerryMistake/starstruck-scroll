// 配布用のファイルを dist に作る
//   dist/starstruck.esm.js  … import で読み込む版（バンドラーや <script type="module"> 向け。圧縮しない）
//   dist/starstruck.min.js  … <script> タグで読み込む版（window.Starstruck になる。圧縮する）
//   dist/starstruck.d.ts    … TypeScript の型
//   dist/starstruck.css     … スクロールバーの標準の見た目（使う人が読み込む。ライブラリは自動で読み込まない）
import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';

const common = {
	bundle: true,
	target: 'es2017',
	legalComments: 'inline', // 先頭の著作権表示（/*! ... */）を残す
	logLevel: 'info',
};

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });

await build({
	...common,
	entryPoints: ['src/starstruck.js'],
	format: 'esm',
	outfile: 'dist/starstruck.esm.js',
});

await build({
	...common,
	entryPoints: ['src/global.js'],
	format: 'iife',
	minify: true,
	outfile: 'dist/starstruck.min.js',
});

await copyFile('src/starstruck.d.ts', 'dist/starstruck.d.ts');
await copyFile('src/starstruck.css', 'dist/starstruck.css');
