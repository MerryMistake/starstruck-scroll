// 自動テスト（npm test で動かす）
// パソコンに入っている Chrome（なければ Edge）を画面なしで動かして、配布物（dist/starstruck.min.js）を確かめる。
// ほかの Chrome 系のブラウザを使う時は、環境変数 BROWSER_PATH に実行ファイルの場所を入れる。
// 環境変数 BROWSER に firefox を入れると、パソコンに入っている Firefox で、webkit を入れると、playwright の WebKit（Safari と同じ系統）で確かめる
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright-core';

const lib = await readFile(new URL('../dist/starstruck.min.js', import.meta.url), 'utf8');
let browser;
const CHROMIUM = !process.env.BROWSER; // Chrome・Edge で動かしているか
// リンクに tabindex="0" を付けているのは、Safari 系では、初期設定だと Tab でリンクに止まらないため

// 時間を短くするため、4つずつ並べて動かす（ページは別々なので、互いに影響しない）
const cases = [];
const test = (name, fn) => cases.push([name, fn]);

before(async () => {
	if (process.env.BROWSER === 'firefox') {
		browser = await firefox.launch({ channel: 'moz-firefox' });
		return;
	}
	if (process.env.BROWSER === 'webkit') {
		browser = await webkit.launch();
		return;
	}
	const candidates = process.env.BROWSER_PATH
		? [{ executablePath: process.env.BROWSER_PATH }]
		: [{ channel: 'chrome' }, { channel: 'msedge' }];
	for (const option of candidates) {
		try {
			browser = await chromium.launch(option);
			return;
		} catch (err) {
			if (option === candidates.at(-1)) throw err;
		}
	}
});
after(() => browser?.close());

// 600×600 の画面に、1000px の区間を5つ並べたページ。setup はページの中で実行する
const open = async (setup, { options = {}, html = '', reducedMotion = 'no-preference' } = {}) => {
	const context = await browser.newContext({ viewport: { width: 600, height: 600 }, reducedMotion });
	const page = await context.newPage();
	const logs = [];
	page.on('console', (m) => logs.push(m.text()));
	page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
	const horizontal = options.axis === 'x';
	await page.setContent(`<!doctype html><style>
		body { margin: 0 } .starstruck { ${horizontal ? 'display: flex; width: 5000px' : 'width: 600px'} }
		section { position: relative; ${horizontal ? 'width: 1000px; height: 600px; flex: none' : 'height: 1000px'} }
		.box { width: 50px; height: 50px } .nest { width: 200px; height: 200px; overflow: auto }
	</style><div class="starstruck">
		<section id="s1"><div id="box" class="box"></div>${html}</section>
		<section id="s2"><div id="pin" class="box"></div></section>
		<section id="s3"></section><section id="s4"></section><section id="s5"></section>
		<div class="endPoint"></div></div>`);
	if (!CHROMIUM && reducedMotion === 'reduce') {
		// 「視差効果を減らす」の設定を変えられないブラウザがあるので、設定を読む所を置き換える
		await page.evaluate(() => {
			const original = window.matchMedia.bind(window);
			window.matchMedia = (query) => (query.includes('prefers-reduced-motion') ? { matches: true } : original(query));
		});
	}
	await page.addScriptTag({ content: lib });
	await page.evaluate(([options, code]) => {
		window.$ = (id) => document.getElementById(id);
		window.frames_run = 0;
		window.star = window.Starstruck(options);
		const handler = new Function('star', 'return (' + code + ')(star)')(window.star) || (() => {});
		window.star.init(() => { window.frames_run += 1; handler(); });
	}, [options, String(setup)]);
	await idle(page);
	return { page, logs, close: () => context.close() };
};

// 動きが止まる（ハンドラが呼ばれなくなる）まで待つ
const idle = async (page) => {
	const stopped = await page.evaluate(async () => {
		// 画面の書き換え10回の間、一度も呼ばれなければ止まっている（時間で待つと、パソコンが重い時に間違える）
		let same = 0, last = -1;
		for (let i = 0; i < 900 && same < 10; i += 1) {
			await new Promise(requestAnimationFrame);
			same = window.frames_run === last ? same + 1 : 0;
			last = window.frames_run;
		}
		return same >= 10;
	});
	if (!stopped) throw new Error('止まらない（アイドルにならない）');
};
const scrollTo = async (page, pos) => {
	await page.evaluate((p) => window.star.scrollToPos(p), pos);
	await page.waitForTimeout(80);
	await idle(page);
};
const position = (page) => page.evaluate(() => {
	const p = window.star.getPos();
	return Math.round(Math.abs(p.y || p.x));
});
const css = (page, id, prop) => page.evaluate(([i, p]) => document.getElementById(i).style.getPropertyValue(p), [id, prop]);
const top = (page, id) => page.evaluate((i) => Math.round(document.getElementById(i).getBoundingClientRect().top), id);
const wheel = async (page, x = 300, y = 500) => {
	await page.mouse.move(x, y);
	await page.mouse.wheel(0, 100);
	await page.waitForTimeout(CHROMIUM ? 80 : 400); // Firefox は、動き始めるまでに少しかかることがある
	await idle(page);
};

const NATIVE = { touchmode: false };
const INERTIA = { touchmode: false, inertia: true };
const modes = { 初期設定: {}, classic: { classic: true }, 標準スクロール: NATIVE, 標準スクロールの慣性: INERTIA };

for (const [name, options] of Object.entries(modes)) {
	test(`${name}：tween は区間の中ほどで半分、過ぎたら終わりの値、戻ると開始の値になる`, async () => {
		const { page, logs, close } = await open(() => () => {
			star.tween({ el: $('box'), view: $('s1'), style: 'left: 0px;', to: [100] });
		}, { options });
		assert.equal(await css(page, 'box', 'left'), '0px');
		assert.equal(await position(page), 0);
		await scrollTo(page, 500);
		assert.equal(await css(page, 'box', 'left'), '50px');
		await scrollTo(page, 3000);
		assert.equal(await css(page, 'box', 'left'), '100px');
		await scrollTo(page, 0);
		assert.equal(await css(page, 'box', 'left'), '0px');
		assert.deepEqual(logs, []);
		await close();
	});

	test(`${name}：start・end で、画面に入った時から抜けるまでを 0〜1 にできる`, async () => {
		const { page, logs, close } = await open(() => () => {
			star.tween({ el: $('box'), view: $('s2'), style: 'left: 0px;', to: [160], start: 'top bottom', end: 'bottom top' });
			star.tweenAttr({ el: $('box'), view: $('s2'), attr: 'data-n', from: '0', to: [100], start: 'top 50%', end: 'top 100px' });
			star.attachClass({ el: $('box'), view: $('s2'), value: 'in', start: 'top bottom', end: 'bottom top', reset: true });
		}, { options });
		const has = () => page.evaluate(() => $('box').classList.contains('in'));
		assert.equal(await has(), false);
		await scrollTo(page, 800); // s2 の先頭は 200。400 / 1600 進んだところ
		assert.equal(await css(page, 'box', 'left'), '40px');
		assert.equal(await page.getAttribute('#box', 'data-n'), '50');
		assert.equal(await has(), true);
		await scrollTo(page, 2500);
		assert.equal(await css(page, 'box', 'left'), '160px');
		assert.equal(await has(), false);
		assert.deepEqual(logs, []);
		await close();
	});

	test(`${name}：pin は区間の間だけ止まり、区間の終わりで一緒に流れる`, async () => {
		const { page, close } = await open(() => () => star.pin({ el: $('pin'), view: $('s2'), offset: 80 }), { options });
		assert.equal(await top(page, 'pin'), 1000);
		await scrollTo(page, 950);
		assert.equal(await top(page, 'pin'), 80);
		await scrollTo(page, 1500);
		assert.equal(await top(page, 'pin'), 80);
		await scrollTo(page, 1950); // s2 の終わりは 50
		assert.equal(await top(page, 'pin'), 0);
		await scrollTo(page, 0);
		assert.equal(await top(page, 'pin'), 1000);
		await scrollTo(page, 1500);
		await page.evaluate(() => star.destroy());
		assert.equal(await css(page, 'pin', 'translate'), '');
		await close();
	});

	test(`${name}：pause の間は操作で動かず、resume で戻る`, async () => {
		const { page, close } = await open(() => () => {}, { options });
		await page.evaluate(() => star.pause());
		assert.equal(await page.evaluate(() => star.isPaused()), true);
		await wheel(page);
		await page.keyboard.press('PageDown');
		await page.waitForTimeout(200);
		assert.equal(await position(page), 0);
		await scrollTo(page, 700); // プログラムからは動かせる
		assert.equal(await position(page), 700);
		await page.waitForTimeout(300); // Firefox は、なめらかな移動が終わった直後のホイールを取りこぼす（ライブラリのないページでも同じ）
		await page.evaluate(() => star.resume());
		await wheel(page);
		assert.ok(await position(page) > 700);
		assert.equal(await page.evaluate(() => document.documentElement.style.overflow), '');
		await close();
	});
}

test('動いている途中で pause すると、その場で止まる', async () => {
	const { page, close } = await open(() => () => {});
	await page.mouse.move(300, 500);
	await page.mouse.wheel(0, 100);
	await page.waitForTimeout(60);
	await page.evaluate(() => star.pause());
	const at = await position(page);
	await idle(page);
	assert.ok(Math.abs(await position(page) - at) <= 1);
	assert.ok(at < 400);
	await close();
});

test('pause のまま destroy しても、html のスタイルが戻る', async () => {
	const { page, close } = await open(() => () => {}, { options: NATIVE });
	await page.evaluate(() => { star.pause(); star.destroy(); });
	assert.equal(await page.evaluate(() => document.documentElement.style.overflow), '');
	await close();
});

for (const [name, options] of Object.entries({ 初期設定: {}, 標準スクロール: NATIVE })) {
	test(`${name}：区間に入ってすぐ（1% 未満）から、スクロールした分だけ動く`, async () => {
		const { page, logs, close } = await open(() => () => {
			const view = $('s1');
			star.tween({ el: $('box'), view, style: 'left: 0px;', to: [1000] });
			star.tweenAttr({ el: $('line'), view, attr: 'stroke-dashoffset', from: '0', to: [1000] });
			star.tweenColor({ el: $('color'), view, from: '#000000', to: '#ffffff' });
			star.scrollpath({ el: $('plane'), txtPath: $('tp'), view, from: '0%', to: [50] });
		}, {
			options,
			html: `<div id="color"></div><svg width="400" height="50" viewBox="0 0 400 50">
				<path id="line" d="M0,25 L400,25" />
				<text font-size="1"><textPath id="tp" href="#line" startOffset="0%">.</textPath></text>
				<rect id="plane" width="1" height="1" /></svg>`,
		});
		const state = () => page.evaluate(() => [
			parseFloat($('box').style.left),
			parseFloat($('line').getAttribute('stroke-dashoffset')),
			+getComputedStyle($('color')).backgroundColor.match(/\d+/)[0],
			parseFloat($('tp').getAttribute('startOffset')),
		]);
		assert.deepEqual(await state(), [0, 0, 0, 0]);
		// 1000px の区間の 5px（0.5%）。1% になるまで 0 のままだと、1% の所で急に飛んで見える
		await scrollTo(page, 5);
		const [left, dash, color, offset] = await state();
		assert.ok(Math.abs(left - 5) < 0.01, `tween ${left}`);
		assert.ok(Math.abs(dash - 5) < 0.01, `tweenAttr ${dash}`);
		assert.equal(color, 1); // 255 の 0.5%
		assert.ok(Math.abs(offset - 0.25) < 0.001, `scrollpath ${offset}`);
		await scrollTo(page, 0);
		assert.deepEqual(await state(), [0, 0, 0, 0]);
		assert.deepEqual(logs, []);
		await close();
	});
}

test('区間をつないだ tween は、飛び越えても今いる区間の値になる（呼ぶ順番によらない）', async () => {
	for (const reverse of [false, true]) {
		const { page, close } = await open(reverse
			? () => () => {
				star.tween({ el: $('box'), view: $('s2'), style: 'left: 100px;', to: [200] });
				star.tween({ el: $('box'), view: $('s1'), style: 'left: 0px;', to: [100] });
			}
			: () => () => {
				star.tween({ el: $('box'), view: $('s1'), style: 'left: 0px;', to: [100] });
				star.tween({ el: $('box'), view: $('s2'), style: 'left: 100px;', to: [200] });
			}, { reducedMotion: 'reduce' }); // 一瞬で移動させて、区間を飛び越える
		await scrollTo(page, 1500);
		assert.equal(await css(page, 'box', 'left'), '150px');
		await close();
	}
});

test('ほかの演出で view が動いても、止まった時には正しい値になる', async () => {
	const { page, close } = await open(() => () => {
		// s2 の位置を変えてから、s2 を基準にする
		star.tween({ el: $('s2'), view: $('s1'), style: 'top: 0px;', to: [200] });
		star.tween({ el: $('box'), view: $('s2'), style: 'left: 0px;', to: [100], start: 'top bottom', end: 'top top' });
	}, { reducedMotion: 'reduce' });
	await scrollTo(page, 750); // s2 の先頭は 1000 + 150 - 750 = 400。200 / 600 進んだところ
	assert.ok(Math.abs(parseFloat(await css(page, 'box', 'left')) - 100 / 3) < 0.01);
	await close();
});

// レイアウトの回数は、Chrome 系でしか測れない
if (CHROMIUM) test('位置の測定は、演出の数が増えても1フレームに1回のレイアウトで済む', async () => {
	const { page, close } = await open(() => {
		const els = [];
		for (let i = 0; i < 300; i += 1) {
			const d = document.createElement('div');
			d.style.position = 'relative';
			d.textContent = i;
			$('s3').append(d);
			els.push(d);
		}
		return () => els.forEach((el) => star.tween({ el, view: el, style: 'margin-left: 0px;', to: [50], start: 'top bottom', end: 'bottom top' }));
	});
	const client = await page.context().newCDPSession(page);
	await client.send('Performance.enable');
	const layouts = async () => (await client.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount').value;
	const [l0, f0] = [await layouts(), await page.evaluate(() => frames_run)];
	await scrollTo(page, 1800);
	const [l1, f1] = [await layouts(), await page.evaluate(() => frames_run)];
	assert.ok(l1 - l0 <= (f1 - f0) * 3 + 5, `${f1 - f0} フレームで ${l1 - l0} 回`);
	await close();
});

test('入れ子のスクロール・Ctrl＋ホイール・右ドラッグでは、ページが動かない', async () => {
	const { page, close } = await open(() => () => {}, { html: '<div id="nest" class="nest"><div style="height: 900px"></div></div>' });
	await wheel(page, 50, 100);
	assert.equal(await position(page), 0);
	await page.evaluate(() => { $('nest').scrollTop = 9999; });
	await wheel(page, 50, 100);
	assert.ok(await position(page) > 300);
	await scrollTo(page, 0);
	await page.evaluate(() => document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, ctrlKey: true, bubbles: true })));
	await page.mouse.move(300, 500);
	await page.mouse.down({ button: 'right' });
	await page.mouse.move(300, 300, { steps: 5 });
	await page.mouse.up({ button: 'right' });
	await page.waitForTimeout(100);
	assert.equal(await position(page), 0);
	await close();
});

test('左ドラッグ・キー・Tab でのフォーカスで動く', async () => {
	const { page, close } = await open(() => () => {}, { html: '<a id="far" href="#s5" tabindex="0" style="position: absolute; top: 900px">link</a>' });
	await page.keyboard.press('End');
	await page.waitForTimeout(80);
	await idle(page);
	assert.equal(await position(page), 4400);
	await page.keyboard.press('Home');
	await page.waitForTimeout(80);
	await idle(page);
	await page.keyboard.press('Tab');
	await page.waitForTimeout(80);
	await idle(page);
	assert.ok(await position(page) > 300);
	await scrollTo(page, 0);
	await page.mouse.move(300, 500);
	await page.mouse.down();
	await page.mouse.move(300, 300, { steps: 5 });
	await page.mouse.up();
	assert.ok(await position(page) > 100);
	await close();
});

test('横スクロールでも、tween・start / end・pin が動く', async () => {
	const { page, close } = await open(() => () => {
		star.tween({ el: $('box'), view: $('s2'), style: 'top: 0px;', to: [160], start: 'left right', end: 'right left' });
		star.pin({ el: $('pin'), view: $('s2') });
	}, { options: { axis: 'x' } });
	await scrollTo(page, 1200); // s2 の左端は -200。800 / 1600 進んだところ
	assert.equal(await css(page, 'box', 'top'), '80px');
	assert.equal(await page.evaluate(() => Math.round($('pin').getBoundingClientRect().left)), 0);
	await close();
});

test('縦のページの途中だけ横に流し、中の要素を横の位置に合わせて動かせる', async () => {
	// 600px の舞台を 1400px 流す。箱は横の 900px の所にあるので、300 で右から入り、950 で左へ抜ける
	const { page, close } = await open(() => {
		const [story, stage, box] = [$('s2'), $('pin'), $('box')];
		stage.style.cssText = 'width: 100%; height: 600px; overflow: hidden';
		stage.innerHTML = '<div id="track" style="position: relative; width: 2000px; height: 100%"></div>';
		box.style.cssText = 'position: absolute; left: 900px';
		$('track').append(box);
		story.style.height = '2000px';
		return () => {
			star.pin({ el: stage, view: story });
			star.tween({ el: $('track'), view: story, style: 'transform: translateX(0px);', to: [-1400], end: '1400px top' });
			star.tween({ el: box, view: story, style: 'top: 0px;', to: [100], start: '900px 600px', end: '950px 0px' });
		};
	});
	for (const [pos, left, want] of [[1300, 600, '0px'], [1625, 275, '50px'], [1950, -50, '100px']]) {
		await scrollTo(page, pos);
		assert.equal(await page.evaluate(() => Math.round($('box').getBoundingClientRect().left)), left);
		assert.equal(await css(page, 'box', 'top'), want);
		assert.equal(await top(page, 'pin'), 0);
	}
	await close();
});

// 600px の舞台で、2000px の帯を流す。箱は 900〜950px、リンクは 1500px の所にある
const flowSetup = (extra, easing) => `() => {
	const [story, stage, box] = [$('s2'), $('pin'), $('box')];
	stage.style.cssText = 'width: 100%; height: 600px; overflow: hidden';
	stage.innerHTML = '<div id="track" style="position: relative; width: 2000px; height: 100%"><a id="link" href="#" tabindex="0" style="position: absolute; left: 1500px; width: 100px">link</a></div>';
	box.style.cssText = 'position: absolute; left: 900px';
	$('track').append(box);
	window.hits = 0;
	return () => {
		star.flow({ el: $('track'), view: story, ${extra} }, ${easing});
		const range = { view: box, axis: 'x', start: 'left right', end: 'right left' };
		star.tween({ el: box, style: 'top: 0px;', to: [100], ...range });
		star.tweenAttr({ el: box, attr: 'data-x', from: '0', to: [200], ...range });
		star.tweenColor({ el: box, from: '#000000', to: '#646464', ...range });
		star.attachClass({ el: box, value: 'in', reset: true, ...range });
		star.attachFn({ view: box, axis: 'x', start: 'center center', fn: () => { window.hits += 1; } });
	};
}`;
const boxState = (page) => page.evaluate(() => {
	const box = $('box'), rect = box.getBoundingClientRect();
	return { left: Math.round(rect.left) + 0, top: Math.round($('pin').getBoundingClientRect().top) + 0, style: parseFloat(box.style.top), attr: parseFloat(box.dataset.x), color: box.style.backgroundColor, on: box.classList.contains('in'), hits: window.hits };
});

for (const [name, options] of [['初期設定', {}], ['classic', { classic: true }], ['標準', { touchmode: false }], ['標準＋慣性', { touchmode: false, inertia: true }]]) {
	test(`${name}：flow の中の要素を、axis: 'x' で横の位置に合わせて動かせる`, async () => {
		const { page, logs, close } = await open(flowSetup('hold: 100'), { options });
		assert.equal(await page.evaluate(() => $('s2').offsetHeight), 2100); // 600 + 1400 + 100
		await scrollTo(page, 1200);
		assert.deepEqual(await boxState(page), { left: 700, top: 0, style: 0, attr: 0, color: 'rgb(0, 0, 0)', on: false, hits: 0 });
		await scrollTo(page, 1625);
		assert.deepEqual(await boxState(page), { left: 275, top: 0, style: 50, attr: 100, color: 'rgb(50, 50, 50)', on: true, hits: 1 });
		await scrollTo(page, 2450); // 流し終わって、止めている間
		assert.deepEqual(await boxState(page), { left: -500, top: 0, style: 100, attr: 200, color: 'rgb(100, 100, 100)', on: false, hits: 1 });
		await scrollTo(page, 1625);
		assert.deepEqual(await boxState(page), { left: 275, top: 0, style: 50, attr: 100, color: 'rgb(50, 50, 50)', on: true, hits: 1 });
		assert.deepEqual(logs, []);
		await page.evaluate(() => star.destroy());
		assert.deepEqual(await page.evaluate(() => [$('s2').style.height, $('track').style.translate, $('pin').style.translate]), ['', '', '']);
		await close();
	});
}

for (const [name, options] of [['初期設定', {}], ['標準', { touchmode: false }]]) {
	test(`${name}：flow の中で、scrollpath と playImg も axis: 'x' で横の位置に合わせて動く`, async () => {
		const { page, logs, close } = await open(() => {
			$('pin').style.cssText = 'width: 100%; height: 600px; overflow: hidden';
			$('pin').innerHTML = `<div id="track" style="position: relative; width: 2000px; height: 100%">
				<div id="card" style="position: absolute; left: 900px; width: 50px; height: 50px"></div>
				<svg width="400" height="100"><path id="route" d="M0,50 H400" /><text font-size="1"><textPath id="tp" href="#route" startOffset="0%">.</textPath></text><rect id="plane" width="1" height="1" /></svg>
				<i class="frame"></i><i class="frame"></i><i class="frame"></i><i class="frame"></i><i class="frame"></i>
				<b class="loop"></b><b class="loop"></b><b class="loop"></b></div>`;
			const frames = document.querySelectorAll('.frame'), loop = document.querySelectorAll('.loop');
			return () => {
				star.flow({ el: $('track'), view: $('s2') });
				const range = { view: $('card'), axis: 'x', start: 'left right', end: 'right left' };
				star.scrollpath({ el: $('plane'), txtPath: $('tp'), from: '0%', to: [80], ...range });
				star.playImg({ el: frames, ...range });
				star.playImg({ el: loop, view: $('card'), axis: 'x', loop: true });
			};
		}, { options });
		const state = () => page.evaluate(() => ({
			offset: parseFloat($('tp').getAttribute('startOffset')),
			x: Math.round(Number($('plane').getAttribute('x'))) + 0,
			shown: [...document.querySelectorAll('.frame')].findIndex((el) => el.style.visibility === 'visible'),
		}));
		const loopMoves = async () => {
			const read = () => page.evaluate(() => document.querySelector('.loop').dataset.current);
			const seen = new Set();
			for (let i = 0; i < 8; i += 1) { seen.add(await read()); await page.waitForTimeout(23); }
			return seen.size > 1;
		};
		const go = async (pos) => { // ループ再生中は止まらないので、時間で待つ
			await page.evaluate((p) => star.scrollToPos(p), pos);
			await page.waitForTimeout(1500);
		};
		await go(1200); // カードは、まだ画面の右の外
		assert.deepEqual(await state(), { offset: 0, x: 0, shown: 0 });
		assert.equal(await loopMoves(), false, '画面の横の外では、ループ再生しない');
		await go(1625); // ちょうど真ん中
		assert.deepEqual(await state(), { offset: 40, x: 160, shown: 3 });
		assert.equal(await loopMoves(), true, '画面の中では、ループ再生する');
		await go(2100); // 左へ抜けた後
		assert.deepEqual(await state(), { offset: 80, x: 320, shown: 4 });
		assert.equal(await loopMoves(), false, '抜けた後は、ループ再生しない');
		assert.deepEqual(logs, []);
		await close();
	});
}

test('flow にイージングを付けても、中の演出は見た目の位置と合う。スクロール中もずれない', async () => {
	const { page, close } = await open(flowSetup('', "'easeInOutCubic'"));
	const gap = () => page.evaluate(() => {
		const left = $('box').getBoundingClientRect().left;
		return Math.abs(Math.min(1, Math.max(0, (600 - left) / 650)) * 100 - parseFloat($('box').style.top));
	});
	for (const pos of [1300, 1600, 1800, 2100]) {
		await scrollTo(page, pos);
		assert.ok(await gap() < 1.01, `${pos}`);
	}
	const worst = await page.evaluate(async () => {
		let max = 0;
		star.scrollToPos(1000);
		for (let i = 0; i < 40; i += 1) {
			await new Promise(requestAnimationFrame);
			const left = $('box').getBoundingClientRect().left;
			max = Math.max(max, Math.abs(Math.min(1, Math.max(0, (600 - left) / 650)) * 100 - parseFloat($('box').style.top)));
		}
		return max;
	});
	assert.ok(worst < 1.01, `動いている間のずれ ${worst}`);
	await close();
});

test('flow は、中身や画面の大きさが変わったら測り直す', async () => {
	const { page, close } = await open(flowSetup(''));
	assert.equal(await page.evaluate(() => $('s2').offsetHeight), 2000);
	await page.evaluate(() => { $('track').style.width = '2500px'; });
	await page.waitForTimeout(100);
	await idle(page);
	assert.equal(await page.evaluate(() => $('s2').offsetHeight), 2500);
	await page.evaluate(() => { $('pin').parentElement.parentElement.style.width = '500px'; $('pin').style.width = '500px'; });
	await page.waitForTimeout(100);
	await idle(page);
	assert.equal(await page.evaluate(() => $('s2').offsetHeight), 2600);
	await close();
});

for (const [name, options] of [['初期設定', {}], ['標準', { touchmode: false }]]) {
	test(`${name}：flow の中のリンクにフォーカスが移ると、見える所まで流れる`, async () => {
		const { page, close } = await open(flowSetup(''), { options, reducedMotion: 'reduce' });
		await page.keyboard.press('Tab');
		await page.waitForTimeout(400);
		await idle(page);
		assert.deepEqual(await page.evaluate(() => [document.activeElement.id, Math.round($('link').getBoundingClientRect().left), $('pin').scrollLeft]), ['link', 250, 0]);
		await close();
	});
}

for (const file of ['README.md', 'README.ja.md']) {
	for (const [name, options] of [['擬似', {}], ['classic', { classic: true }], ['標準', NATIVE]]) {
		test(`${name}：${file} の flow の例が、何も足さなくても動く`, async () => {
			const readme = (await readFile(new URL('../' + file, import.meta.url), 'utf8')).replace(/\r/g, '');
			const section = readme.split('\n#### ').find((s) => s.startsWith('`flow('));
			const [html, style, js] = ['html', 'css', 'js'].map((l) => section.split('```' + l + '\n')[1].split('\n```')[0]);
			const context = await browser.newContext({ viewport: { width: 1000, height: 600 } });
			const page = await context.newPage();
			const logs = [];
			page.on('console', (m) => logs.push(m.text()));
			page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
			await page.setContent(`<!doctype html><style>body { margin: 0 } ${style}</style>${html}`);
			await page.addScriptTag({ content: lib });
			await page.addScriptTag({ content: `const star = window.star = Starstruck(${JSON.stringify(options)});\n${js}` });
			await page.waitForTimeout(300);
			// 流す長さは、列の幅 2200 − 画面の幅 1000。区間の先頭（600）から 600 進むと、600 流れる
			const state = () => page.evaluate(() => {
				const box = (s) => document.querySelector(s).getBoundingClientRect();
				return [box('.starstruck').width, box('#story').height, Math.round(box('#track').left)];
			});
			await page.evaluate(() => star.scrollToPos(1200));
			await page.waitForFunction(() => Math.round(Math.abs(star.getPos().y)) === 1200);
			await page.waitForTimeout(300);
			assert.deepEqual(await state(), [1000, 1800, -600]);
			// 画面の幅が変わっても、合わせ直す
			await page.setViewportSize({ width: 800, height: 600 });
			await page.waitForTimeout(500);
			assert.deepEqual((await state()).slice(0, 2), [800, 600 + 1760 - 800]);
			assert.deepEqual(logs, []);
			await context.close();
		});
	}
}

test('flow は、幅を指定した .starstruck の大きさと位置を変えない', async () => {
	const { page, logs, close } = await open(() => {
		const wrap = document.querySelector('.starstruck');
		wrap.style.cssText = 'color: red';
		document.head.insertAdjacentHTML('beforeend', '<style>body { margin-left: 20px }</style>');
		$('pin').style.cssText = 'height: 600px; width: 600px; overflow: hidden';
		$('pin').innerHTML = '<div id="track" style="width: 1600px; height: 100%"></div>';
		return () => star.flow({ el: $('track'), view: $('s2') });
	});
	const state = () => page.evaluate(() => { const w = document.querySelector('.starstruck'), r = w.getBoundingClientRect(); return [r.left, r.width, w.style.right]; });
	assert.deepEqual(await state(), [20, 600, '']);
	assert.deepEqual(logs, []);
	await close();
});

test('flow が幅を合わせた .starstruck も、destroy で元に戻る', async () => {
	const { page, close } = await open(() => {
		document.querySelector('.starstruck').style.cssText = 'width: auto';
		$('pin').style.cssText = 'width: auto; height: 600px; overflow: hidden';
		$('pin').innerHTML = '<div id="track" style="width: 1600px; height: 100%"></div>';
		return () => star.flow({ el: $('track'), view: $('s2') });
	});
	const state = () => page.evaluate(() => { const w = document.querySelector('.starstruck'); return [w.offsetWidth, $('s2').offsetHeight, w.style.cssText]; });
	assert.deepEqual((await state()).slice(0, 2), [600, 1600]);
	await page.evaluate(() => star.destroy());
	assert.deepEqual(await state(), [600, 1000, '']); // Starstruck() を呼んだ時の状態（スタイルなし）
	await close();
});

test('flow で流すものがない時は、コンソールで知らせる', async () => {
	const { logs, close } = await open(() => {
		$('pin').style.cssText = 'height: 600px; width: 600px';
		$('pin').innerHTML = '<div id="track" style="width: 300px">x</div>';
		return () => star.flow({ el: $('track'), view: $('s2') });
	});
	assert.equal(logs.length, 1);
	assert.match(logs[0], /nothing to move.*not wider than "stage"/);
	await close();
});

test('flow の使い方が違う時は、コンソールで知らせて、伸び続けない', async () => {
	const { page, logs, close } = await open(() => {
		$('pin').style.cssText = 'height: 100%; width: 100%';
		$('pin').innerHTML = '<div id="track" style="width: 2000px">x</div>';
		return () => {
			star.flow({ el: $('track'), view: $('s2') });
			star.flow({ el: $('pin'), view: $('s2') });
			star.tween({ el: $('box'), view: $('s1'), axis: 'z', style: 'top: 0px;', to: [100] });
		};
	});
	assert.equal(await page.evaluate(() => $('s2').offsetHeight), 1000);
	assert.equal(logs.length, 3);
	assert.match(logs.join(), /must not depend on "view"/);
	assert.match(logs.join(), /view > stage > el/);
	assert.match(logs.join(), /"axis" must be "x" or "y"/);
	await close();
});

test('横スクロールのページでは、flow は縦に流れる', async () => {
	const { page, close } = await open(() => {
		$('pin').style.cssText = 'width: 600px; height: 600px; overflow: hidden';
		$('pin').innerHTML = '<div id="track" style="position: relative; height: 1600px"></div>';
		return () => star.flow({ el: $('track'), view: $('s2') });
	}, { options: { axis: 'x' } });
	assert.equal(await page.evaluate(() => $('s2').offsetWidth), 1600);
	await scrollTo(page, 1400);
	assert.deepEqual(await page.evaluate(() => { const r = $('track').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }), [0, -400]);
	await close();
});

test('tweenColor は、今いる区間の色になる', async () => {
	const { page, close } = await open(() => () => {
		star.tweenColor({ el: $('box'), view: $('s1'), from: '#000000', to: '#646464' });
		star.tweenColor({ el: $('box'), view: $('s2'), from: [100, 100, 100], to: '#c8c8c8', start: 'top top', end: 'bottom top' });
	});
	await scrollTo(page, 500);
	assert.equal(await css(page, 'box', 'background-color'), 'rgb(50, 50, 50)');
	await scrollTo(page, 1500);
	assert.equal(await css(page, 'box', 'background-color'), 'rgb(150, 150, 150)');
	await scrollTo(page, 4000);
	assert.equal(await css(page, 'box', 'background-color'), 'rgb(200, 200, 200)');
	await scrollTo(page, 0);
	assert.equal(await css(page, 'box', 'background-color'), 'rgb(0, 0, 0)');
	await close();
});

test('playImg・scene・attachFn が動く', async () => {
	const { page, close } = await open(() => {
		window.fired = 0;
		return () => {
			star.playImg({ el: document.querySelectorAll('.f'), view: $('s1') });
			star.playImg({ el: document.querySelectorAll('.g'), view: $('s2'), start: 'top bottom', end: 'top top' });
			star.scene({ el: $('box'), view: $('s1'), prop: 'left', unit: 'px', end: 300 }, 2);
			star.attachFn({ view: $('s2'), fn: () => { window.fired += 1; }, start: 'top bottom' });
		};
	}, { html: '<i class="f"></i>'.repeat(10) + '<i class="g"></i>'.repeat(10) });
	const shown = (c) => page.evaluate((c) => [...document.querySelectorAll(c)].findIndex((i) => i.style.visibility === 'visible'), c);
	await scrollTo(page, 300);
	assert.equal(await shown('.f'), 3);
	assert.equal(await css(page, 'box', 'left'), '150px');
	assert.equal(await page.evaluate(() => fired), 0);
	await scrollTo(page, 700); // s2 は 300 / 600
	assert.equal(await shown('.g'), 5);
	assert.equal(await css(page, 'box', 'left'), '300px');
	await scrollTo(page, 2000);
	assert.equal(await shown('.g'), 9);
	assert.equal(await page.evaluate(() => fired), 1);
	await close();
});

test('使い方の間違いは、英語で1回だけ知らせて、ほかの処理は止めない', async () => {
	const { page, logs, close } = await open(() => () => {
		star.pin({ el: null, view: $('s1') });
		star.tween({ el: $('box'), view: $('s1'), style: 'left: 0px;', to: [100], start: 'topp bottom' });
	});
	await scrollTo(page, 500);
	assert.equal(await css(page, 'box', 'left'), '50px');
	assert.equal(logs.length, 2);
	assert.match(logs[0], /pin\(\): "el" must be an element/);
	assert.match(logs[1], /"start" must be a position such as "top bottom"/);
	await close();
});

test('destroy の後に、作り直して動かせる', async () => {
	const { page, logs, close } = await open(() => () => {});
	await scrollTo(page, 900);
	await page.evaluate(() => {
		star.destroy();
		window.star = Starstruck({});
		star.init(() => { frames_run += 1; star.tween({ el: $('box'), view: $('s1'), style: 'left: 0px;', to: [100] }); });
	});
	await idle(page);
	await scrollTo(page, 500);
	assert.equal(await css(page, 'box', 'left'), '50px');
	assert.equal(await page.locator('.starstruck-scrollbar__container').count(), 1);
	assert.deepEqual(logs, []);
	await close();
});

test('標準スクロールの慣性：ホイールで、初期設定と同じ量だけ滑る。sticky と window.scrollY も使える', async () => {
	const went = [];
	for (const options of [{}, INERTIA]) {
		const { page, logs, close } = await open(() => {
			$('pin').style.cssText = 'position: sticky; top: 10px';
			return () => {};
		}, { options });
		await wheel(page);
		went.push(await position(page));
		if (options === INERTIA) {
			assert.equal(await page.evaluate(() => Math.round(scrollY)), went[1]);
			await scrollTo(page, 1400);
			assert.equal(await top(page, 'pin'), 10);
			assert.equal(await page.locator('.starstruck-scrollbar__container').count(), 0);
		}
		assert.deepEqual(logs, []);
		await close();
	}
	assert.ok(went[0] > 400 && Math.abs(went[0] - went[1]) <= 15, went.join(' / '));
});

test('標準スクロールの慣性：キーで動かした後や、滑っている途中でも、位置が飛ばない', async () => {
	const { page, close } = await open(() => () => {}, { options: INERTIA });
	await page.evaluate(() => window.scrollTo(0, 2000)); // ほかのスクリプトやスクロールバーで動いた
	await page.waitForTimeout(100);
	await wheel(page);
	const a = await position(page);
	assert.ok(a > 2300 && a < 2600, String(a));
	// 滑っている途中でキーを押すと、キーの動きが優先される
	await page.mouse.wheel(0, 100);
	await page.waitForTimeout(60);
	await page.keyboard.press('Home');
	await page.waitForTimeout(1500);
	assert.equal(await position(page), 0);
	await close();
});

test('標準スクロールの慣性：滑っている途中で上の高さが変わっても、見ている場所が保たれて、滑り続ける', async () => {
	const { page, close } = await open(() => () => {}, { options: INERTIA });
	await scrollTo(page, 2200);
	await page.mouse.move(300, 300);
	await page.mouse.wheel(0, 100);
	await page.waitForTimeout(60);
	await page.evaluate(() => { $('s1').style.height = '1200px'; });
	await page.waitForTimeout(80);
	await idle(page);
	const at = await position(page);
	assert.ok(at > 2200 + 200 + 380 && at < 2200 + 200 + 480, String(at));
	await close();
});

test('標準スクロールの慣性：端・入れ子・Ctrl・横向き・「視差効果を減らす」では、ブラウザに任せる', async () => {
	const nest = '<div id="nest" class="nest"><div style="height: 900px"></div></div>';
	const taken = (page, id, init) => page.evaluate(([id, init]) => {
		const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
		(id ? $(id) : document.body).dispatchEvent(e);
		return e.defaultPrevented;
	}, [id, init]);
	const { page, close } = await open(() => () => {}, { options: INERTIA, html: nest });
	assert.equal(await taken(page, '', { deltaY: -100 }), false); // もう先頭にいる
	assert.equal(await taken(page, 'nest', { deltaY: 100 }), false);
	assert.equal(await taken(page, '', { deltaY: 100, ctrlKey: true }), false);
	assert.equal(await taken(page, '', { deltaX: 100, deltaY: 10 }), false);
	assert.equal(await taken(page, '', { deltaY: 100 }), true);
	await scrollTo(page, 99999);
	assert.equal(await position(page), 4400);
	assert.equal(await taken(page, '', { deltaY: 100 }), false); // もう終わりにいる
	await close();

	const reduced = await open(() => () => {}, { options: INERTIA, reducedMotion: 'reduce' });
	assert.equal(await taken(reduced.page, '', { deltaY: 100 }), false);
	await reduced.close();
});

test('標準スクロールの慣性：ページ内リンクで、その場所まで移動する（コンテナの外にヘッダーがあっても合う）', async () => {
	const { page, close } = await open(() => {
		const header = document.createElement('header');
		header.style.height = '300px';
		document.body.prepend(header);
		star.addLocalNav('nav');
		return () => {};
	}, { options: INERTIA, html: '<a class="nav" href="#s3">link</a>' });
	await page.click('.nav');
	await page.waitForTimeout(80);
	await idle(page);
	assert.ok(Math.abs(await top(page, 's3')) <= 1);
	await page.keyboard.press('End');
	await page.waitForTimeout(1200);
	assert.equal(await position(page), 4700);
	await close();
});

test('inertia を初期設定で渡すと、警告を出す', async () => {
	const { logs, close } = await open(() => () => {}, { options: { inertia: true } });
	assert.equal(logs.length, 1);
	assert.match(logs[0], /"inertia" only works with "touchmode: false"/);
	await close();
});

// 指の動きを再現する。points は指の位置 [x, y] の並び。最後の位置で少し止めてから離すので、慣性は付かない（fling を true にすると、すぐに離す）
const swipe = async (page, points, { id = '', fling = false, type = 'touch' } = {}) => {
	await page.evaluate(async ([points, id, fling, type]) => {
		const target = id ? $(id) : document.body;
		const fire = (name, [x, y]) => {
			let e;
			if (type === 'mouse') {
				e = new MouseEvent({ start: 'mousedown', move: 'mousemove', end: 'mouseup' }[name], { bubbles: true, clientX: x, clientY: y, button: 0 });
			} else {
				// Touch を作れないブラウザ（Firefox・WebKit のパソコン版）でも動くように、ライブラリが読む値だけを持たせる
				e = new Event('touch' + name, { bubbles: true, cancelable: true });
				e.changedTouches = [{ clientX: x, clientY: y }];
			}
			target.dispatchEvent(e);
		};
		fire('start', points[0]);
		for (const p of points.slice(1)) {
			await new Promise(requestAnimationFrame);
			fire('move', p);
		}
		if (!fling) await new Promise((r) => setTimeout(r, 150));
		fire('end', points.at(-1));
	}, [points, id, fling, type]);
	await idle(page);
};
const line = (from, to, n = 10) => Array.from({ length: n + 1 }, (_, i) => from.map((v, k) => Math.round(v + (to[k] - v) * i / n)));
const both = (page) => page.evaluate(() => { const p = window.star.getPos(); return [Math.round(-p.x) || 0, Math.round(-p.y) || 0]; });

for (const [name, options] of [['初期設定', { axis: 'x' }], ['classic', { axis: 'x', classic: true }]]) {
	test(`横スクロール（${name}）：指を縦に動かしても、横に動かしても、動かした分だけ進む`, async () => {
		const { page, logs, close } = await open(() => () => {}, { options });
		await swipe(page, line([300, 500], [300, 200])); // 上へ 300px → 先へ
		assert.deepEqual(await both(page), [300, 0]);
		assert.equal(await page.evaluate(() => Math.round(document.getElementById('s1').getBoundingClientRect().left)), -300);
		await swipe(page, line([300, 200], [300, 300])); // 下へ 100px → 前へ
		assert.deepEqual(await both(page), [200, 0]);
		await swipe(page, line([500, 300], [200, 300])); // 左へ 300px → 先へ
		assert.deepEqual(await both(page), [500, 0]);
		await swipe(page, line([200, 300], [300, 300])); // 右へ 100px → 前へ
		assert.deepEqual(await both(page), [400, 0]);
		assert.deepEqual(logs, []);
		await close();
	});
}

test('横スクロール：指の向きは動き始めで決まり、途中で曲げても変わらない', async () => {
	const { page, close } = await open(() => () => {}, { options: { axis: 'x' } });
	await swipe(page, [...line([300, 500], [310, 300]), ...line([310, 300], [500, 300]).slice(1)]); // 縦に 200px の後、右に曲げる
	assert.deepEqual(await both(page), [200, 0]);
	await swipe(page, [...line([500, 300], [300, 290]), ...line([300, 290], [300, 500]).slice(1)]); // 横に 200px の後、下に曲げる
	assert.deepEqual(await both(page), [400, 0]);
	// 動き始めのごく小さなぶれでは、向きを決めない
	await swipe(page, [[300, 500], [302, 500], ...line([302, 498], [302, 400])]);
	assert.deepEqual(await both(page), [500, 0]);
	await close();
});

test('横スクロール：指を縦に払うと慣性で進み、両端で止まる', async () => {
	const { page, close } = await open(() => () => {}, { options: { axis: 'x' } });
	await swipe(page, line([300, 100], [300, 400]), { fling: true }); // 先頭で下に払う
	assert.deepEqual(await both(page), [0, 0]);
	await swipe(page, line([300, 500], [300, 300]), { fling: true });
	const [x] = await both(page);
	assert.ok(x > 260 && x < 4400, String(x));
	await scrollTo(page, 4300);
	await swipe(page, line([300, 500], [300, 200]), { fling: true });
	assert.deepEqual(await both(page), [4400, 0]);
	await close();
});

test('横スクロール：マウスで縦にドラッグしても動かず、縦に送れる要素の上では、その要素に任せる', async () => {
	const nest = '<div id="nest" class="nest"><div style="height: 900px"></div></div>';
	const { page, close } = await open(() => () => {}, { options: { axis: 'x' }, html: nest });
	await swipe(page, line([300, 500], [300, 200]), { type: 'mouse' });
	assert.deepEqual(await both(page), [0, 0]);
	await swipe(page, line([500, 300], [300, 300]), { type: 'mouse' });
	assert.deepEqual(await both(page), [200, 0]);
	await swipe(page, line([100, 150], [100, 50]), { id: 'nest' });
	assert.deepEqual(await both(page), [200, 0]);
	await page.evaluate(() => { $('nest').scrollTop = 9999; }); // 端まで来たら、ページが動く
	await swipe(page, line([100, 150], [100, 50]), { id: 'nest' });
	assert.deepEqual(await both(page), [300, 0]);
	await page.evaluate(() => star.pause());
	await swipe(page, line([300, 500], [300, 200]));
	assert.deepEqual(await both(page), [300, 0]);
	await close();
});

test('縦スクロール：指を横に動かしても進まず、縦に動かした分だけ進む', async () => {
	const { page, close } = await open(() => () => {});
	await swipe(page, line([500, 300], [200, 300]));
	assert.deepEqual(await both(page), [0, 0]);
	await swipe(page, line([300, 500], [300, 200]));
	assert.deepEqual(await both(page), [0, 300]);
	await close();
});

test('横スクロール：動いている間だけ、下に引いた時の再読み込みを止め、destroy() で元に戻す', async () => {
	const { page, close } = await open(() => () => {}, { options: { axis: 'x' } });
	const value = () => page.evaluate(() => document.documentElement.style.overscrollBehaviorY);
	assert.equal(await value(), 'contain');
	await page.evaluate(() => star.destroy());
	assert.equal(await value(), '');
	await close();
});

describe('starstruck', { concurrency: CHROMIUM ? 4 : 1 }, () => {
	cases.forEach(([name, fn]) => it(name, fn));
});
