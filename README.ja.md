# Starstruck

[English](README.md) | 日本語

慣性のある、なめらかなスクロールと、スクロールに合わせた演出をまとめて扱える JavaScript ライブラリです。

- 慣性スクロール（ホイール・タッチ・ドラッグ・キーボード）と、横スクロール
- スクロールに合わせて、スタイル・属性（SVG のパスなど）・背景色を変える
- SVG のパスに沿って要素を動かす、連番画像をパラパラ漫画のように再生する
- 自作のスクロールバー（つまんで動かせる）と、ページ内リンク
- 動きがない時はタイマーを止めるので、止まっている間は処理しない

依存しているライブラリはありません。npm のパッケージ名は `starstruck-scroll` です。

**デモ：** https://merry-mistake.com/scroll/

## 目次

- [インストール](#インストール)
- [HTML と CSS](#html-と-css)
  - [スクロールバーの CSS](#スクロールバーの-css)
- [使い方](#使い方)
- [オプション](#オプション)
- [進み具合の決まり方](#進み具合の決まり方)
- [メソッド](#メソッド)
- [イージング](#イージング)
- [キーボード・フォーカス・ページ内検索](#キーボードフォーカスページ内検索)
- [エラーメッセージ](#エラーメッセージ)
- [開発](#開発)
- [参考にしたもの](#参考にしたもの)
- [ライセンス](#ライセンス)

## インストール

### npm

```sh
npm install starstruck-scroll
```

```js
import Starstruck from 'starstruck-scroll'
```

TypeScript の型ファイルも入っています。

### `<script>` タグ

`dist/starstruck.min.js` を読み込むと、`window.Starstruck` として使えます。

```html
<script src="https://unpkg.com/starstruck-scroll"></script>
```

## HTML と CSS

スクロールさせる中身を、クラス `starstruck` の要素で包みます。

```html
<body>
	<div class="starstruck">
		<section id="section1">...</section>
		<section id="section2">...</section>
		<!-- コンテンツ全体の進み具合を使う時だけ置く（setEndPoint() を参照） -->
		<div class="endPoint"></div>
	</div>
</body>
```

### スクロールバーの CSS

スクロールバーは、ライブラリが `<body>` の最後に追加します。標準の見た目は `starstruck.css` に入っています。**ライブラリは CSS を自動では読み込まない**ので、自分で読み込んでください。

```js
import 'starstruck-scroll/starstruck.css'
```

```html
<link rel="stylesheet" href="https://unpkg.com/starstruck-scroll/dist/starstruck.css">
```

縦スクロールでは画面の右端に、横スクロール（`axis: 'x'`）では下端に、細いバーを出します。バーはつまんで動かせます。

見た目は、次の変数を上書きして変えます。

```css
:root {
	--starstruck-scrollbar-size: 6px; /* バーの太さ */
	--starstruck-scrollbar-offset: 2px; /* 画面の端からバーまでの間隔 */
	--starstruck-scrollbar-radius: 999px; /* 角の丸み */
	--starstruck-scrollbar-color: rgba(128, 128, 128, 0.55); /* バーの色 */
	--starstruck-scrollbar-color-active: rgba(128, 128, 128, 0.85); /* ホバー中・つまんでいる間の色 */
	--starstruck-scrollbar-z-index: 9999; /* 重なりの順 */
}
```

`starstruck.css` のセレクターは `:where()` で包んで、詳細度を 0 にしています。変数で足りない時は、`.starstruck-scrollbar__container` と `.starstruck-scrollbar__bar` を自分の CSS で指定すれば、読み込む順に関係なく、そちらが優先されます。

| クラス | 付く要素・場面 |
| --- | --- |
| `starstruck-scrollbar__container` | バーの入れ物 |
| `starstruck-scrollbar__bar` | バー |
| `is-horizontal` | 横スクロールの時、入れ物と `<body>` に付く |
| `is-dragging` | バーをつまんで動かしている間、バーに付く |

バーの長さと、スクロールに合わせた位置（`position: fixed` と `transform`、`classic: true` では `top` / `left`）は、ライブラリが `style` 属性で設定します。CSS では指定しないでください。

## 使い方

1. `starstruck.css` を読み込み、`Starstruck()` を呼びます（ページごとに 1 回）。
2. スクロールのたびに呼ぶ関数を `init()` に渡します。この関数の中で、`tween()` などの演出を呼びます。
3. ページを離れる時は `destroy()` を呼びます。

```js
import Starstruck from 'starstruck-scroll'
import 'starstruck-scroll/starstruck.css' // スクロールバーの見た目

const star = Starstruck({ friction: 0.9 })
star.setEndPoint() // コンテンツ全体の進み具合を使う時だけ

const box = document.getElementById('box')
const section1 = document.getElementById('section1')

star.init(() => {
	// section1 を通り過ぎる間に、box を右へ 300px 動かして消す
	star.tween({
		el: box,
		view: section1,
		style: 'left: 0px; opacity: 1;',
		to: [300, 0],
	}, 1, 'easeOutCubic')
})

// ページ内リンク（<a class="js-nav" href="#section2">）
star.addLocalNav('js-nav')
```

### React

`destroy()` を呼ぶと、ページを再読み込みしなくても、次の画面で `Starstruck()` から作り直せます。

```jsx
import { useLayoutEffect } from 'react'
import Starstruck from 'starstruck-scroll'

const Page = () => {
	// useEffect だと、画面の要素が消えてから後片付けまでの間にタイマーが動くことがあるので useLayoutEffect を使う
	useLayoutEffect(() => {
		const star = Starstruck({ friction: 0.9 })
		star.init(() => {
			// 演出
		})
		return () => star.destroy()
	}, [])

	return <div className="starstruck">...</div>
}
```

`destroy()` を呼ばずに `Starstruck()` をもう一度呼んだ時は、前の分を自動で片付けてから作り直し、コンソールに警告を出します。

## オプション

| 名前 | 初期値 | 説明 |
| --- | --- | --- |
| `axis` | `'y'` | スクロールの向き。`'x'` で横スクロール。ホイールの縦の動きや、指の縦の動きでも横に進みます（指を上に動かすと先へ、下に動かすと前へ）。 |
| `touchmode` | `true` | `false` で、ブラウザ本来のスクロールを使います（慣性スクロールにしない）。`position: sticky` / `fixed` や `window.scrollY` が普段どおり使え、自作のスクロールバーは出ません。`axis: 'x'` の時は `false` にしないでください。 |
| `inertia` | `false` | `touchmode: false` と一緒に `true` にすると、ブラウザ本来のスクロールに慣性を付けます。[標準スクロールに慣性を付ける](#標準スクロールに慣性を付ける)を参照。 |
| `keyboard` | `true` | `false` で、キーボード操作だけを止めます。 |
| `classic` | `false` | `true` で、中身を `transform` ではなく `top` / `left` で動かします。`transform` に対応していないブラウザでは自動で `true` になります。 |
| `friction` | `0.9` | 慣性の残り具合。`0` 以上 `1` 未満。`0` で慣性なし、`1` に近いほど長く滑ります。 |
| `spring` | `1` | 目標の位置に引き寄せる力。`0` より大きい数。 |
| `speed` | `50` | ホイール 1 回で加わる勢いの上限（px）。慣性で滑るので、実際に進む量はこれより大きく、初期値では 1 回で約 450px 進みます。進む量を減らす時は、`speed` か `friction` を小さくします。 |
| `speedScrollTo` | `0.5` | ページ内リンクで移動する時の速さ。`0` より大きく `1` 以下。 |
| `tick` | `16` | 動きの計算の基準にするフレームの長さ（ミリ秒）。`friction` と `spring` は、この長さ 1 回分あたりの値です。画面の書き換えの間隔（60Hz・120Hz など）が違っても、同じ速さで動きます。 |

範囲外の値や、知らないオプション名を渡した時は、コンソールに警告を出して初期値を使います。

### 標準スクロールに慣性を付ける

```js
const star = Starstruck({ touchmode: false, inertia: true })
```

ホイールは初期設定と同じように滑りますが、ブラウザの本物のスクロール位置を動かします。`position: sticky` / `fixed` や `window.scrollY`、それらを使うほかのライブラリもそのまま動きます。

| | 初期設定 | `touchmode: false` | `touchmode: false` ＋ `inertia: true` |
| --- | --- | --- | --- |
| ホイール | 慣性あり | ブラウザ | 慣性あり |
| タッチ | ライブラリの慣性 | ブラウザ | ブラウザ |
| マウスでつかんで動かす | できる | できない | できない |
| ページ内リンクと `scrollToPos()` | 慣性あり | ブラウザ | 慣性あり |
| キーボード | ライブラリが動かす | ブラウザ | ブラウザ |
| スクロールバー | ライブラリが付ける | ブラウザ | ブラウザ |
| コンテンツの中の `position: sticky` / `fixed` | 効かない | 効く | 効く |

- `friction`・`spring`・`speed` は、ホイールだけに効きます。タッチは、端末本来の慣性で動きます。
- OS の「視差効果を減らす」設定が有効な時は、ホイールに慣性を付けません。
- タッチでスクロールしている間、`pin()` で止めた要素が少し遅れて見えることがあります。このモードでは `position: sticky` を使ってください。
- ページ全体に CSS の `scroll-snap-type` を指定している時は、一緒に使わないでください。

## 進み具合の決まり方

`tween()` などの演出は、`view` に渡した要素を基準に、進み具合（0〜1）を決めます。

- `view` の**先頭**が画面の先頭（横スクロールでは左端）に来た時が **0**
- `view` の**終わり**が画面の先頭に来た時が **1**

1 を過ぎると、最後の値のまま止まります。

### 始まりと終わりの位置を変える

`start` と `end` で、進み具合が 0 になる位置と 1 になる位置を選べます。「**`view` の中の位置、画面の中の位置**」の順に書き、その 2 つが重なった時を表します。

```js
// card が画面の下から入ってきた時から、card の中央が画面の中央に来るまで
star.tween({
	el: card,
	view: card,
	style: 'opacity: 0;',
	to: [1],
	start: 'top bottom',
	end: 'center center',
})
```

| 値 | 意味 |
| --- | --- |
| `top` / `left` | 先頭 |
| `center` | 中央 |
| `bottom` / `right` | 終わり |
| `80%` | 先頭から測った、長さに対する割合 |
| `100px` | 先頭からの距離 |

- 初期値は `start: 'top top'`、`end: 'bottom top'` です。片方だけでも指定できます。
- 2 つ目を省略すると、画面の先頭（横スクロールでは左端）になります。
- `tween()`、`tweenAttr()`、`tweenColor()`、`scrollpath()`、`playImg()`（進み具合でコマを選ぶ時）、`attachClass()` / `dettachClass()`、`attachFn()`（`start` だけ）で使えます。
- 進み具合は、ページのスクロールの向きの位置で決まります。`axis: 'x'` か `axis: 'y'` を渡すと、向きを変えられます。[`flow()`](#flowoptions-easing) で横に流れる中の要素に使います。
- 演出で `view` 自身の位置が変わると、進み具合も変わります。動かない親要素を `view` にしてください。

### ページの終わり

ページの最後の要素は、画面の先頭まで来る前にスクロールが終わるので、1 まで進みません。コンテンツ全体で 0〜1 にしたい時は、`setEndPoint()` を呼んで、`view` に `star.endPoint` を渡します。

## メソッド

`Starstruck()` の戻り値（下の例では `star`）のメソッドです。

### 基本

| メソッド | 説明 |
| --- | --- |
| `init(handler)` | スクロールのたびに呼ぶ関数を登録して、動かし始めます。 |
| `destroy()` | 後片付けをします。タイマーを止め、イベントを外し、スクロールバーを消し、`<body>` とコンテナのスタイルを元に戻します。 |
| `setEndPoint(containerSelector?, endPointSelector?)` | コンテンツ全体の終わりを表す要素を設定します。省略時は `('.starstruck', '.endPoint')`。設定した要素は `star.endPoint` で使えます。 |
| `scrollToPos(px)` | ページの先頭（横スクロールでは左端）から、指定した位置まで移動します。 |
| `pause()` / `resume()` | 利用者の操作（ホイール・タッチ・ドラッグ・キー・スクロールバー）によるスクロールを止める・再開する。[スクロールを止める](#スクロールを止める)を参照。 |
| `isPaused()` | `pause()` で止めている間は `true` を返す。 |
| `addLocalNav(className, events?)` | クラス `className` のリンク（`href="#id"`）を押すと、その id の要素まで移動するようにします。リンク先の要素が画面の先頭にある間、リンクにクラス `is-current` が付きます。URL の `#id` は書き換えますが、ブラウザの履歴は増やしません。`events` の初期値は `'click'`。 |
| `getPos()` | 今のスクロール位置 `{ x, y }`。慣性スクロールでは中身を動かした量（下・右に進むとマイナス）、`touchmode: false` では `pageXOffset` / `pageYOffset` です。 |
| `getViewPos(el)` | 要素の位置を、`getPos()` と同じ基準で返します。 |
| `addEvent(target, type, fn, options?)` / `remEvent(target, type, fn)` | イベントの登録と解除。`addEvent` で登録したものは、`destroy()` でまとめて外れます。 |

### 演出

どの演出も、`init()` に渡した関数の中で呼びます。

#### `tween(options, speed?, easing?)`

スタイルの中の数値を、進み具合に合わせて変えます。

```js
star.tween({
	el: box, // 書き換える要素
	view: section1, // 進み具合の基準
	style: 'top: 0px; opacity: 1;', // 開始時のスタイル
	to: [200, 0], // style の中の数値それぞれの終了値
}, 1, 'easeInOutSine')
```

- プロパティごとに書き込むので、`style` に書いていないスタイルは残ります。
- `speed` を渡すと、計算した値をその数で割ります（初期値 `1`）。マイナスを渡すと向きが逆になります。
- `roundOff: true` で、計算した値を整数に丸めます。

#### `tweenAttr(options, speed?, easing?)`

属性の値の中の数値を変えます。SVG のパスなど、どんな属性にも使えます。

```js
star.tweenAttr({
	el: path,
	view: section1,
	attr: 'd',
	from: 'M0, 0 L100, 0 100, 100',
	to: [0, 0, 100, 0, 100, 50],
})
```

- `attr: 'style'` にすると、インラインスタイルが丸ごと置き換わります。ほかのスタイルを残したい時は `tween()` を使ってください。

`tween()` と `tweenAttr()` は、`style` / `from` に含まれる**数値の数**と、`to` の**数**をそろえてください。そろっていない時は、コンソールにエラーを出します。

##### 数値として扱わない数字（エスケープ）

`style` / `from` の中の数字は、**すべて**数値として扱います。`translate3d(` の `3` のように、名前の一部になっている数字も同じです。数値として扱わない数字は、前に `\` を付けてください。`\` は出力されません。

```js
star.tween({
	el: box,
	view: section1,
	style: String.raw`transform: translate\3d(0px, 0px, 0px);`, // 3 は文字のまま
	to: [0, -200, 0],
})
```

- 普通の文字列リテラルでは `\` を 2 つ重ねて書きます（`'translate\\3d(0px, 0px, 0px)'`）。`String.raw` を使うと 1 つで書けます。
- `\` の後ろに続く数字とピリオドは、まとめて文字になります（`\12` → `12`）。
- `\` を 1 つ出力したい時は `\\` と書きます。`\` の後ろが数字・ピリオド・`\` 以外なら、`\` はそのまま出力されます。
- 色コード（`#1a2b3c`）の中の数字も数値になります。色を変える時は `tweenColor()` を使ってください。

#### `tweenColor(options)`

背景色を変えます。色は `'#fff'` / `'#ffffff'` か、`[255, 255, 255]` で渡します。

```js
star.tweenColor({ el: section2, view: section2, from: '#ffffff', to: '#003366' })
```

- `view` が始まる前は `from`、終わった後は `to` の色のまま止まります。
- 同じ要素に、`view` を変えて何回でも呼べます。今いる区間の色だけが使われるので、3 色以上をつなげます。

```js
star.tweenColor({ el: sky, view: section1, from: '#141d4a', to: '#c7658a' }) // 夜 → 夜明け
star.tweenColor({ el: sky, view: section2, from: '#c7658a', to: '#5cabe2' }) // 夜明け → 真昼
```

#### `scene(options, speed?)`

`view` の先頭が画面の先頭を過ぎてから進んだ量を、`speed` で割った値を CSS プロパティに設定します。

```js
star.scene({ el: box, view: section1, prop: 'top', unit: 'px', end: 300 }, 2)
```

`end` を渡すと、値がそれ以上にならなくなります。

#### `pin(options)`

`view` が画面を通り過ぎる間、要素を画面の同じ位置に止めておきます（`position: sticky` のような動き）。コンテンツの中で `sticky` や `fixed` が効かない、慣性スクロールの時に使います。

```html
<section id="story" style="height: 300vh">
	<div id="stage" style="height: 100vh">...</div>
</section>
```

```js
star.pin({ el: stage, view: story })
```

- `el` は `view` の中に置き、`view` を `el` より長くします。長さの差の分だけ、`el` が止まります。
- `offset` で、画面の先頭から何 px の位置で止めるかを指定できます（初期値 `0`）。ヘッダーの分を空ける時などに使います。
- `el` の CSS の `translate` プロパティを書き換えるので、`transform` は別に使えます。`translate` に対応していないブラウザでは `transform` を使います。
- `touchmode: false` の時は、`position: sticky` のほうがなめらかです。

#### `flow(options, easing?)`

縦に進むページの途中だけを、横に流します。`stage` を画面に止め、`el` を横に流します。流す長さを測って `view` の高さを決め、画面や中身の大きさが変わったら測り直すところまで、すべて自動です。

```html
<div class="starstruck">
	<section class="page">...</section>
	<section id="story">
		<div id="stage">
			<div id="track">
				<div class="card"><p>1</p></div>
				<div class="card"><p>2</p></div>
				<div class="card"><p>3</p></div>
			</div>
		</div>
	</section>
	<section class="page">...</section>
</div>
```

```css
.page {
	height: 100vh;
}
#stage {
	height: 100vh;
	overflow: hidden;
}
#track {
	position: relative;
	display: flex;
	align-items: center;
	gap: 20vw;
	box-sizing: border-box;
	width: max-content;
	height: 100%;
	padding: 0 30vw;
}
.card {
	width: 40vw;
}
```

```js
const track = document.getElementById('track')
const story = document.getElementById('story')
const cards = document.querySelectorAll('.card')

star.init(() => {
	// track の親を画面に止めて、track を横に流す
	star.flow({ el: track, view: story })

	cards.forEach((card) => {
		star.tween({
			el: card.firstElementChild,
			view: card,
			axis: 'x', // card の横の位置で決める
			style: 'transform: translateY(100px); opacity: 0;',
			to: [0, 1],
			start: 'left right', // card の左端が、画面の右端に来た時
			end: 'center center', // card の中央が、画面の中央に来た時
		})
	})
})
```

| オプション | 初期値 | 内容 |
| --- | --- | --- |
| `el` | （必須） | 横に流す要素。画面より長い横並びの要素（`width: max-content` など） |
| `view` | （必須） | 区間の要素。**高さはライブラリが決めます** |
| `stage` | `el` の親 | 流している間、画面に止めておく要素。高さは `100vh` などを自分で指定します |
| `offset` | `0` | 画面の先頭から何 px の位置で止めるか |
| `hold` | `0` | 流し終わったあと、止めておく長さ（スクロールの px） |

- `view` の中に `stage`、その中に `el` を置きます。
- 縦のページで `.starstruck` に幅を指定していない時は、`el` に合わせて広がらないように、ライブラリが画面の幅に収めます。
- `el` が `stage` より長くない時は、流すものがないので、コンソールに警告を出します。
- **中の要素の演出には `axis: 'x'` を付けます。** 進み具合が、要素の実際の横の位置で決まります。そのため、`flow()` にイージングを付けても、中の演出はずれません。
- `flow()` は、中の要素の演出より先に呼びます。
- 中のリンクなどに Tab キーで移った時と、中の要素へのページ内リンク（`addLocalNav()`）を押した時は、その要素が見える所まで進みます。
- `el` と `stage` の CSS の `translate` プロパティを書き換えます。`destroy()` で、`view` の高さも含めて元に戻ります。
- 横スクロールのページ（`axis: 'x'`）では、縦に流れます。中の要素には `axis: 'y'` を付けます。

#### `scrollpath(options, speed?, easing?)`

SVG のパスに沿って要素を動かし、パスの向きに合わせて回転させます。基準になる `<textPath>` には、文字を 1 文字以上入れておきます（透明でかまいません）。

```js
star.scrollpath({
	el: airplane, // 動かす SVG の要素
	txtPath: document.getElementById('txtpath'), // パスに沿わせた <textPath>
	view: star.endPoint,
	from: '0%',
	to: [100],
}, 1, 'easeInOutSine')
```

#### `playImg(options)`

連番画像を 1 枚ずつ表示して、動画のように見せます。表示するコマが変わった時だけ書き換えます。

```js
// 初期化の時に 1 回だけ取得したものを渡すのがおすすめ
const frames = document.querySelectorAll('.frames img')

star.init(() => {
	star.playImg({ el: frames, view: section3 }) // スクロールに合わせてコマを選ぶ
})
```

| 設定 | 動き |
| --- | --- |
| `loop` も `autoplay` もなし | `view` の中での進み具合に合わせてコマを選びます。 |
| `loop: true` | `view` が画面内にある間、ループ再生します。 |
| `autoplay: true` | `view` が画面内にある間、最後のコマまで再生して止まります。 |
| `view` を省略 | 画像が画面内にある間、ループ再生します。 |

`el` の代わりに `class: 'クラス名'` でも指定できます。画面の外にある時は再生しません。

#### `attachClass(options)` / `dettachClass(options)`

`view` の先頭が画面の先頭に来たら、`el` にクラスを付けます（`dettachClass` は外します）。

```js
star.attachClass({ el: header, view: section2, value: 'is-dark', reset: true })
```

`reset: true` で、`view` を通り過ぎたら元に戻します。

要素が画面に入ってきた時にクラスを付けるには、`start` を使います。

```js
star.attachClass({ el: card, view: card, value: 'is-visible', start: 'top 80%' })
```

#### `attachFn(options)`

`view` の先頭が画面の先頭に来た時に、関数を 1 回だけ呼びます。

```js
star.attachFn({ view: section3, fn: () => console.log('section3') })
```

同じ `view` と同じ関数の組み合わせでは、1 回だけ呼びます。`init()` に渡した関数の中で毎回 `() => ...` と書いても、2 回目以降は呼びません。もう一度呼べるようになるのは、`Starstruck()` から作り直した時です。

### スクロールを止める

モーダルを開いている間、後ろのページを止めておけます。

```js
const openModal = () => {
	modal.hidden = false
	star.pause()
}
const closeModal = () => {
	modal.hidden = true
	star.resume()
}
```

- 動いている途中なら、その場で止まります。
- モーダルの中にある、中でスクロールできる要素は動きます。
- 止めている間も、`scrollToPos()` とページ内リンクではページが動きます。
- 再生中の連番画像は、再生を続けます。
- `touchmode: false` の時は、`<html>` に `overflow: hidden` を付け、`resume()` で元に戻します。

### そのほか

| メソッド・プロパティ | 説明 |
| --- | --- |
| `easing` | イージング関数の一覧。 |
| `rgbToHsl(r, g, b)` / `hslToRgb(h, s, l)` | RGB（0〜255）と HSL（0〜360・0〜100・0〜100）の変換。 |
| `toHex(r, g, b)` / `toDcml(hex)` | RGB とカラーコード（`'#ffffff'`）の変換。 |

## イージング

`tween()` / `tweenAttr()` / `scrollpath()` の第 3 引数でイージングを指定できます。省略すると `linear`（直線的な変化）です。

```js
// 名前で指定する
star.tween({ el, view, style: 'top: 0px;', to: [50] }, 1, 'easeOutCubic')

// 進み具合 t（0〜1）を受け取って、0〜1 を返す関数も渡せる
star.tweenAttr({ el, view, attr: 'x', from: '0', to: [100] }, 1, (t) => t * t)
```

| カーブ | In（だんだん速く） | Out（だんだんゆっくり） | InOut（ゆっくり→速く→ゆっくり） |
| --- | --- | --- | --- |
| 2 次関数 | `easeInQuad` | `easeOutQuad` | `easeInOutQuad` |
| 3 次関数 | `easeInCubic` | `easeOutCubic` | `easeInOutCubic` |
| 4 次関数 | `easeInQuart` | `easeOutQuart` | `easeInOutQuart` |
| 5 次関数 | `easeInQuint` | `easeOutQuint` | `easeInOutQuint` |
| 正弦（Sine） | `easeInSine` | `easeOutSine` | `easeInOutSine` |
| 指数関数（Expo） | `easeInExpo` | `easeOutExpo` | `easeInOutExpo` |
| 円（Circ） | `easeInCirc` | `easeOutCirc` | `easeInOutCirc` |
| 跳ねるボール（Bounce） | `easeInBounce` | `easeOutBounce` | `easeInOutBounce` |

Bounce は、ボールが床に落ちて 3 回跳ねて止まる動きです。Out は終わりで跳ね、In は始めで跳ねます（値が 0〜1 の間で上下します）。

## キーボード・フォーカス・ページ内検索

慣性スクロールでも、次の操作でスクロールできます。

| 操作 | 動き |
| --- | --- |
| ↑ / ↓（横スクロールでは ← / → も） | 40px ずつ |
| PageUp / PageDown、Shift+Space / Space | 画面の 9 割ずつ |
| Home / End | 先頭 / 末尾 |
| Tab キーで画面外のリンクなどにフォーカスが移った時 | その要素が見える位置まで |
| ページ内検索などで、画面外の文字が選ばれた時 | その文字が見える位置まで |

- 中でスクロールできる要素（コード欄や長いメニューなど）の上では、ホイールやタッチでその要素が動き、端まで来るとページが動きます。モーダルなどで、端まで来てもページを動かしたくない時は、その要素に `overscroll-behavior: contain` を指定します。
- 入力欄（input / textarea / select / contenteditable）では、キー本来の動きを優先します。ボタンやリンクの上の Space も、そのまま押す操作になります。
- OS の「視差効果を減らす」（`prefers-reduced-motion`）が有効な時は、ページ内リンクやキー操作での移動をアニメーションさせずに一瞬で移動します。
- ページ内検索は、ブラウザが見つけた文字を選んだ時だけ追いかけられます（Firefox は検索のたびに、Chrome は検索バーを閉じた時）。

## エラーメッセージ

使い方の間違いは、`Starstruck:` で始まる英語のメッセージでコンソールに知らせます。スクロールのたびに呼ばれる処理でも、同じメッセージは 1 回だけ出します。

- 要素が見つからない（`view` や `el` が `null` など）時は、その呼び出しだけを飛ばします。ほかの演出とスクロールは止まりません。
- `init()` に渡した関数の中でエラーが起きても、スクロールは止まりません。
- クラス `starstruck` の要素がない時だけは、何もできないので `Starstruck()` が例外を投げます。

## 開発

```sh
npm install
npm run build
```

`npm test` で、ビルドしたあと、パソコンに入っている Chrome（なければ Edge）を使って自動テストをします。ほかの Chromium 系のブラウザを使う時は、環境変数 `BROWSER_PATH` に実行ファイルの場所を入れます。

`npm run build` で、`dist` に次のファイルができます。

| ファイル | 用途 |
| --- | --- |
| `starstruck.esm.js` | `import` で読み込む版 |
| `starstruck.min.js` | `<script>` タグで読み込む版（`window.Starstruck`） |
| `starstruck.d.ts` | TypeScript の型 |
| `starstruck.css` | スクロールバーの標準の見た目（使う人が読み込む） |

ソースは `src/starstruck.js`、型は `src/starstruck.d.ts` です。ES2017 に対応したブラウザ向けに出力します。

## 参考にしたもの

イージングの種類と名前（Quad / Cubic / Sine / Expo / Circ / Bounce などと、In / Out / InOut の分け方）は、Robert Penner 氏の「Robert Penner's Easing Equations」の考え方を参考にしています。実装は各曲線の数式（Bounce は床で跳ね返るボールの放物線）から独自に書き起こしたもので、元のコードは使用・複製していません。

- Robert Penner's Easing Functions: http://robertpenner.com/easing/

## ライセンス

MIT License。詳しくは [LICENSE](LICENSE) を参照してください。
