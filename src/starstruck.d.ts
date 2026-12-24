/*!
 * Starstruck (starstruck-scroll) type definitions
 * (c) 2026 MerryMistake
 * Released under the MIT License.
 */

/**
 * Takes progress t (0 to 1) and returns an eased value (0 at t=0, 1 at t=1)
 *
 * 進み具合 t（0〜1）を受け取り、補正した値（t=0 で 0、t=1 で 1）を返す関数
 */
export type EasingFunction = (t: number) => number;

/**
 * Names of the built-in easings
 *
 * 用意されているイージングの名前
 */
export type EasingName =
	| 'linear'
	| 'easeInQuad' | 'easeOutQuad' | 'easeInOutQuad'
	| 'easeInCubic' | 'easeOutCubic' | 'easeInOutCubic'
	| 'easeInQuart' | 'easeOutQuart' | 'easeInOutQuart'
	| 'easeInQuint' | 'easeOutQuint' | 'easeInOutQuint'
	| 'easeInSine' | 'easeOutSine' | 'easeInOutSine'
	| 'easeInExpo' | 'easeOutExpo' | 'easeInOutExpo'
	| 'easeInCirc' | 'easeOutCirc' | 'easeInOutCirc'
	| 'easeInBounce' | 'easeOutBounce' | 'easeInOutBounce';

/**
 * An easing, given as a name or a function. Defaults to linear
 *
 * イージングの指定。名前か、関数を渡す。省略すると linear
 */
export type Easing = EasingName | EasingFunction;

/**
 * Options for Starstruck()
 *
 * Starstruck() に渡すオプション
 */
export interface StarstruckOptions {
	/**
	 * Scroll direction. 'x' for horizontal scrolling. Vertical wheel movement and vertical swipes also move the page sideways. Default: 'y'
	 *
	 * スクロールの向き。'x' で横スクロール。ホイールの縦の動きや、指の縦の動きでも横に進む。初期値 'y'
	 */
	axis?: 'x' | 'y';
	/**
	 * Set to false to use the browser's native scrolling instead of inertial scrolling. Default: true. Do not set to false with axis: 'x'
	 *
	 * false でブラウザ本来のスクロールを使う（擬似スクロールにしない）。初期値 true。axis: 'x' の時は false にしない
	 */
	touchmode?: boolean;
	/**
	 * Set to true together with touchmode: false to add inertia to the wheel, in-page links and scrollToPos() while keeping the browser's native scrolling. Default: false
	 *
	 * touchmode: false と一緒に true にすると、ブラウザ本来のスクロールのまま、ホイール・ページ内リンク・scrollToPos() に慣性を付ける。初期値 false
	 */
	inertia?: boolean;
	/**
	 * Set to false to turn off keyboard control only (arrow keys, PageUp/PageDown, Space, Home/End). Default: true
	 *
	 * false でキーボード操作（矢印キー・PageUp/PageDown・Space・Home/End）だけを止める。初期値 true
	 */
	keyboard?: boolean;
	/**
	 * Set to true to move the content with top / left instead of transform. Default: false (automatically true in browsers without transform support)
	 *
	 * true で、擬似スクロールを transform ではなく top / left で動かす。初期値 false（transform に対応していないブラウザでは自動で true）
	 */
	classic?: boolean;
	/**
	 * Strength of the pull toward the target position. Must be greater than 0. Default: 1
	 *
	 * 目標位置に引き寄せる力。0 より大きい数。初期値 1
	 */
	spring?: number;
	/**
	 * How much of the momentum is kept. From 0 up to, but not including, 1. 0 means no inertia; values closer to 1 glide for longer. Default: 0.9
	 *
	 * 慣性の残り具合。0 以上 1 未満。0 で慣性なし、1 に近いほど長く滑る。初期値 0.9
	 */
	friction?: number;
	/**
	 * Maximum push added per wheel step, in px. Inertia carries the page further (about 450px per step with the defaults). Must be greater than 0. Default: 50
	 *
	 * ホイール 1 回で加わる勢いの上限（px）。慣性で滑るので、実際に進む量はこれより大きい（初期値では 1 回で約 450px）。0 より大きい数。初期値 50
	 */
	speed?: number;
	/**
	 * Speed of in-page link scrolling. Greater than 0, up to 1. Default: 0.5
	 *
	 * ページ内リンクで移動する時の速さ。0 より大きく 1 以下。初期値 0.5
	 */
	speedScrollTo?: number;
	/**
	 * Reference frame length for motion calculations, in milliseconds. spring and friction are values per frame of this length. Default: 16
	 *
	 * 動きの計算の基準にするフレームの長さ（ミリ秒）。spring・friction はこの長さ 1 回分あたりの値。初期値 16
	 */
	tick?: number;
}

/**
 * An element. If null / undefined is passed (for example, because of a wrong selector), an error is logged to the console and only that call is skipped
 *
 * 要素の指定。null / undefined を渡した時（セレクタの間違いなど）は、コンソールにエラーを出してその呼び出しだけを飛ばす
 */
export type Target<T extends Element = Element> = T | null | undefined;

/**
 * A position in px
 *
 * 位置（px）
 */
export interface Point {
	x: number;
	y: number;
}

/**
 * Positions where progress starts (0) and ends (1).
 * Each is written as "point on view, then point on the screen", and is reached when the two meet, e.g. 'top bottom'.
 * Use top, center, bottom, left, right, a percentage ('80%') or pixels ('100px'). If the second is omitted, it is the top of the screen
 *
 * 進み具合が 0 になる位置（start）と、1 になる位置（end）。
 * 「view の中の位置、画面の中の位置」の順に書き、その 2 つが重なった時を表す。例: 'top bottom'
 * top・center・bottom・left・right、割合（'80%'）、px（'100px'）が使える。2 つ目を省略すると画面の先頭
 */
export interface ViewRange {
	/**
	 * Default: 'top top'
	 *
	 * 初期値 'top top'
	 */
	start?: string;
	/**
	 * Default: 'bottom top'
	 *
	 * 初期値 'bottom top'
	 */
	end?: string;
	/**
	 * Direction whose position decides progress. Pass 'x' for elements inside flow(), which move sideways. Default: the scroll direction of the page
	 *
	 * 進み具合を、どちらの向きの位置で決めるか。flow() で横に流れる中の要素には 'x' を渡す。省略時は、ページのスクロールの向き
	 */
	axis?: 'x' | 'y';
}

/**
 * Settings for changing the numbers in a string as the user scrolls (shared by tween / tweenAttr)
 *
 * スクロールに合わせて文字列の中の数値を変える設定（tween / tweenAttr 共通）
 */
interface TemplateTweenBase extends ViewRange {
	/**
	 * Element to change
	 *
	 * 書き換える要素
	 */
	el: Target<Element>;
	/**
	 * Element that progress is based on. 0 when its start reaches the top of the screen, 1 when its end does
	 *
	 * 進み具合の基準にする要素。この要素の先頭が画面の先頭に来た時が 0、終わりが画面の先頭に来た時が 1
	 */
	view: Target<Element>;
	/**
	 * End value for each number in from (style for tween). The counts must match. Digits in names (such as the 3 in translate3d) also count, so put a \ before any digit that is not a value (e.g. String.raw`translate\3d(`)
	 *
	 * from（tween では style）に含まれる数値それぞれの終了値。数をそろえる。名前の一部の数字（translate3d の 3 など）も数値に数えるので、数値にしない数字は前に \ を付ける（例: String.raw`translate\3d(`）
	 */
	to: number[];
	/**
	 * Set to true to round the calculated values to integers (for values that only accept integers, such as rgb())
	 *
	 * true で計算した値を整数に丸める（rgb() など整数しか受け付けない値に使う）
	 */
	roundOff?: boolean;
}

/**
 * Options for tween()
 *
 * tween() の設定
 */
export interface TweenOptions extends TemplateTweenBase {
	/**
	 * Starting style, e.g. 'top: 0px; opacity: 1;'. Properties are written one by one, so other styles are kept
	 *
	 * 開始時のスタイル。例: 'top: 0px; opacity: 1;'。プロパティごとに書き込むので、ほかのスタイルは残る
	 */
	style: string;
}

/**
 * Options for tweenAttr()
 *
 * tweenAttr() の設定
 */
export interface TweenAttrOptions extends TemplateTweenBase {
	/**
	 * Name of the attribute to change, e.g. 'd' (SVG path), 'startOffset', 'style'
	 *
	 * 書き換える属性の名前。例: 'd'（SVG のパス）、'startOffset'、'style'
	 */
	attr: string;
	/**
	 * Starting attribute value, e.g. 'M0, 0 L100, 0'. With attr: 'style', the entire inline style is replaced
	 *
	 * 開始時の属性値。例: 'M0, 0 L100, 0'。attr: 'style' の時はインラインスタイルが丸ごと置き換わる
	 */
	from: string;
}

/**
 * Options for tweenColor()
 *
 * tweenColor() の設定
 */
export interface TweenColorOptions extends ViewRange {
	el: Target<HTMLElement>;
	view: Target<Element>;
	/**
	 * Starting background color: '#fff' / '#ffffff' or [255, 255, 255]
	 *
	 * 開始時の背景色。'#fff' / '#ffffff' か、[255, 255, 255]
	 */
	from: string | [number, number, number];
	/**
	 * Ending background color
	 *
	 * 終了時の背景色
	 */
	to: string | [number, number, number];
}

/**
 * Options for attachClass() / dettachClass()
 *
 * attachClass() / dettachClass() の設定
 */
export interface ClassOptions extends ViewRange {
	/**
	 * Element to add the class to or remove it from
	 *
	 * クラスを付け外しする要素
	 */
	el: Target<Element>;
	/**
	 * Reference element. The class changes when its start reaches the top of the screen
	 *
	 * 基準にする要素。この要素の先頭が画面の先頭に来たら切り替わる
	 */
	view: Target<Element>;
	/**
	 * Class name to add or remove
	 *
	 * 付け外しするクラス名
	 */
	value: string;
	/**
	 * Set to true to undo the change once view has scrolled past
	 *
	 * true で、view を通り過ぎたら元に戻す
	 */
	reset?: boolean;
}

/**
 * Options for attachFn()
 *
 * attachFn() の設定
 */
export interface AttachFnOptions extends Pick<ViewRange, 'start' | 'axis'> {
	/**
	 * Reference element. fn is called once, when its start reaches the top of the screen
	 *
	 * 基準にする要素。この要素の先頭が画面の先頭に来たら fn を 1 回だけ呼ぶ
	 */
	view: Target<Element>;
	fn: () => void;
}

/**
 * Options for scene()
 *
 * scene() の設定
 */
export interface SceneOptions {
	el: Target<HTMLElement>;
	view: Target<Element>;
	/**
	 * CSS property to change, e.g. 'top'
	 *
	 * 変える CSS プロパティ。例: 'top'
	 */
	prop: string;
	/**
	 * Unit, e.g. 'px'. Default: ''
	 *
	 * 単位。例: 'px'。初期値 ''
	 */
	unit?: string;
	/**
	 * Upper limit of the value
	 *
	 * 値の上限
	 */
	end?: number;
}

/**
 * Options for pin()
 *
 * pin() の設定
 */
export interface PinOptions {
	/**
	 * Element to keep in place. Put it inside view
	 *
	 * 止める要素。view の中に置く
	 */
	el: Target<HTMLElement>;
	/**
	 * Section to keep it in place for. It must be longer than el
	 *
	 * 止めておく区間の要素。el より長くする
	 */
	view: Target<Element>;
	/**
	 * Distance from the top of the screen (the left edge for horizontal scrolling) in px. Default: 0
	 *
	 * 画面の先頭（横スクロールでは左端）から何 px の位置で止めるか。初期値 0
	 */
	offset?: number;
}

/**
 * Options for flow()
 *
 * flow() の設定
 */
export interface FlowOptions {
	/**
	 * Element to move sideways: a row wider than the screen (e.g. display: flex; width: max-content)
	 *
	 * 横に流す要素。画面より長い、横並びの要素（display: flex; width: max-content など）
	 */
	el: Target<HTMLElement>;
	/**
	 * Section that contains stage. Its height is set by the library
	 *
	 * stage を入れた区間の要素。高さはライブラリが決める
	 */
	view: Target<HTMLElement>;
	/**
	 * Element to keep on screen while el moves. Give it its own height, such as 100vh. Default: the parent of el
	 *
	 * 流している間、画面に止めておく要素。高さは 100vh などを自分で指定する。省略時は el の親
	 */
	stage?: Target<HTMLElement>;
	/**
	 * Distance from the top of the screen in px where stage stays. Default: 0
	 *
	 * 画面の先頭から何 px の位置で止めるか。初期値 0
	 */
	offset?: number;
	/**
	 * How long to stay after el has finished moving, in px of scrolling. Default: 0
	 *
	 * 流し終わったあと、止めておく長さ（スクロールの px）。初期値 0
	 */
	hold?: number;
}

/**
 * Options for scrollpath()
 *
 * scrollpath() の設定
 */
export interface ScrollPathOptions extends ViewRange {
	/**
	 * Element to move along the path (an SVG element)
	 *
	 * パスに沿って動かす要素（SVG の要素）
	 */
	el: Target<Element>;
	/**
	 * SVG textPath element, containing text, that positions are based on
	 *
	 * 位置の基準にする、文字の入った SVG の textPath 要素
	 */
	txtPath: Target<Element>;
	view: Target<Element>;
	/**
	 * Where on the path to start, e.g. '0%'
	 *
	 * パスのどこから始めるか。例: '0%'
	 */
	from: string;
	/**
	 * Where on the path to end, e.g. [100]
	 *
	 * パスのどこで終えるか。例: [100]
	 */
	to: number[];
	roundOff?: boolean;
}

/**
 * Options for playImg()
 *
 * playImg() の設定
 */
export interface PlayImgOptions extends ViewRange {
	/**
	 * List of images in the sequence. We recommend querying it once, during setup
	 *
	 * 連番画像のリスト。初期化の時に 1 回だけ取得したものを渡すのがおすすめ
	 */
	el?: ArrayLike<Element>;
	/**
	 * Class name, as an alternative to el
	 *
	 * el の代わりにクラス名でも指定できる
	 */
	class?: string;
	/**
	 * Reference element. If omitted, the sequence loops while it is on screen
	 *
	 * 基準にする要素。省略すると、画面内にある間ループ再生する
	 */
	view?: Target<Element>;
	/**
	 * Set to true to loop while view is on screen
	 *
	 * true で、view が画面内にある間ループ再生する
	 */
	loop?: boolean;
	/**
	 * Set to true to play to the last frame and stop, once view is on screen
	 *
	 * true で、view が画面内に入ったら最後のコマまで再生して止まる
	 */
	autoplay?: boolean;
}

/**
 * The object returned by Starstruck()
 *
 * Starstruck() の戻り値
 */
export interface StarstruckInstance {
	/**
	 * Registers the function to run on every scroll update, and starts the library
	 *
	 * スクロールのたびに呼ぶ関数を登録して動かし始める
	 */
	init(handler: (...args: any[]) => void): void;
	/**
	 * Cleans up. Call this when leaving the page or screen
	 *
	 * 後片付けをする。ページ（画面）を離れる時に呼ぶ
	 */
	destroy(): void;

	/**
	 * Sets the element that marks the end of the whole content. Defaults to ('.starstruck', '.endPoint')
	 *
	 * コンテンツ全体の終わりを表す要素を設定する。省略時は ('.starstruck', '.endPoint')
	 */
	setEndPoint(containerSelector?: string, endPointSelector?: string): void;
	/**
	 * The element set by setEndPoint(). Pass it as view to get progress through the whole content
	 *
	 * setEndPoint() で設定した要素。view に渡すと、コンテンツ全体での進み具合になる
	 */
	endPoint?: HTMLElement | null;

	/**
	 * Current scroll position. With inertial scrolling, how far the content has been moved (negative when scrolled down or right); with native scrolling, pageXOffset / pageYOffset
	 *
	 * 今のスクロール位置。擬似スクロールでは移動量（下・右に進むとマイナス）、ブラウザのスクロールでは pageXOffset / pageYOffset
	 */
	getPos(): Point;
	/**
	 * Returns the position of an element, on the same basis as getPos()
	 *
	 * 要素の位置を、getPos() と同じ基準で返す
	 */
	getViewPos(view: Element): Point;
	/**
	 * Scrolls to a position in px, measured from the top of the page (the left edge for horizontal scrolling)
	 *
	 * ページの先頭（横スクロールでは左端）から指定した位置（px）まで移動する
	 */
	scrollToPos(pos: number): void;

	/**
	 * Stops scrolling by the user (wheel, touch, drag, keys and scrollbar), for example while a modal is open. scrollToPos() and in-page links still work
	 *
	 * 利用者の操作（ホイール・タッチ・ドラッグ・キー・スクロールバー）によるスクロールを止める。モーダルを開いた時などに使う。scrollToPos() とページ内リンクは動く
	 */
	pause(): void;
	/**
	 * Allows scrolling again after pause()
	 *
	 * pause() で止めたスクロールを再開する
	 */
	resume(): void;
	/**
	 * true while paused with pause()
	 *
	 * pause() で止めている間は true
	 */
	isPaused(): boolean;

	tween(options: TweenOptions, speed?: number, easing?: Easing): void;
	tweenAttr(options: TweenAttrOptions, speed?: number, easing?: Easing): void;
	/**
	 * Changes the background color. Stays at from before view and at to after it. When called several times on the same el with different view elements, only the color for the current section is used
	 *
	 * 背景色を変える。view の前では from、後では to のまま止まる。同じ el に view を変えて複数回呼ぶと、今いる区間の色だけが使われる
	 */
	tweenColor(options: TweenColorOptions): void;
	scene(options: SceneOptions, speed?: number): void;
	scrollpath(options: ScrollPathOptions, speed?: number, easing?: Easing): void;
	playImg(options: PlayImgOptions): void;
	/**
	 * Keeps el at the same place on the screen while view scrolls past, like position: sticky
	 *
	 * view が画面を通り過ぎる間、el を画面の同じ位置に止めておく（position: sticky のような動き）
	 */
	pin(options: PinOptions): void;
	/**
	 * Turns one section of a vertical page sideways: keeps stage on screen, moves el, sets the height of view, and measures again when sizes change.
	 * To animate elements inside, pass them as view with axis: 'x'
	 *
	 * 縦に進むページの途中だけを横に流す。stage を画面に止め、el を流し、view の高さを決め、大きさが変わったら測り直す。
	 * 中の要素の演出は、その要素を view に渡して axis: 'x' を付ける
	 */
	flow(options: FlowOptions, easing?: Easing): void;
	attachClass(options: ClassOptions): void;
	dettachClass(options: ClassOptions): void;
	attachFn(options: AttachFnOptions): void;

	/**
	 * Makes links with the class className (href="#id") scroll to the element with that id
	 *
	 * クラス名 className のリンク（href="#id"）を押すと、その id の要素までスクロールするようにする
	 */
	addLocalNav(className: string, events?: string): void;

	/**
	 * The collection of easing functions
	 *
	 * イージング関数の一覧
	 */
	readonly easing: Record<EasingName, EasingFunction>;

	/**
	 * Adds an event listener. Listeners added here are all removed by destroy()
	 *
	 * 登録したイベントは destroy() でまとめて外れる
	 */
	addEvent(el: EventTarget, event: string, fn: EventListener, options?: AddEventListenerOptions | boolean): void;
	remEvent(el: EventTarget, event: string, fn: EventListener): void;

	/**
	 * Color conversion between RGB (0–255) and HSL (0–360, 0–100, 0–100)
	 *
	 * 色の変換（0〜255 の RGB と、0〜360・0〜100・0〜100 の HSL）
	 */
	rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number };
	hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number };
	toHex(r: number, g: number, b: number): string;
	/**
	 * Converts '#fff' / '#ffffff' to { r, g, b }. Returns false if it cannot be parsed
	 *
	 * '#fff' / '#ffffff' を { r, g, b } にする。読めない時は false
	 */
	toDcml(hex: string): { r: number; g: number; b: number } | false;
}

/**
 * The Starstruck function
 *
 * Starstruck 本体
 */
export interface StarstruckConstructor {
	(option?: StarstruckOptions): StarstruckInstance;
	/**
	 * The same object as the latest return value of Starstruck(). undefined until Starstruck() has been called
	 *
	 * 最後に作った Starstruck() の戻り値と同じオブジェクト。Starstruck() を1回も呼んでいない間は undefined
	 */
	readonly fn?: StarstruckInstance;
	readonly prototype?: StarstruckInstance;
}

declare const Starstruck: StarstruckConstructor;
export default Starstruck;
