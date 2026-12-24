// 自動テスト（npm test で動かす）
// パソコンに入っている Chrome（なければ Edge）を画面なしで動かして、配布物（dist/starstruck.min.js）を確かめる。
// ほかのブラウザを使う時は、環境変数 BROWSER_PATH に実行ファイルの場所を入れる
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const lib = await readFile(new URL('../dist/starstruck.min.js', import.meta.url), 'utf8');
let browser;

// 時間を短くするため、4つずつ並べて動かす（ページは別々なので、互いに影響しない）
const cases = [];
const test = (name, fn) => cases.push([name, fn]);

before(async () => {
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
	await page.waitForTimeout(80);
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

test('位置の測定は、演出の数が増えても1フレームに1回のレイアウトで済む', async () => {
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
	const { page, close } = await open(() => () => {}, { html: '<a id="far" href="#s5" style="position: absolute; top: 900px">link</a>' });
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

describe('starstruck', { concurrency: 4 }, () => {
	cases.forEach(([name, fn]) => it(name, fn));
});
