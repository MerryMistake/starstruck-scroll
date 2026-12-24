/*!
 * Starstruck (starstruck-scroll) v0.5.0
 * (c) 2026 MerryMistake
 * Released under the MIT License.
 */
/**
 * Starstruck を作る（ページごとに1回呼ぶ）。戻り値のメソッドでスクロールに合わせた演出を登録する
 * 例: const star = Starstruck({ friction: 0.9 }); star.init(handler); // ページを離れる時は star.destroy()
 * @param {object} [option] オプション（README を参照）
 */
const Starstruck = function (option) {
    option = option || {}; // optionが省略された場合は空のオブジェクトとする

    // コンテンツを入れる要素がないと何もできないので、分かりやすいメッセージで止める
    // （このまま進むと "Cannot read properties of undefined (reading 'clientWidth')" になり、原因が分からない）
    if (!document.getElementsByClassName("starstruck")[0]) {
        throw new Error("Starstruck: no element with the class \"starstruck\" was found. Wrap the scrolling content in <div class=\"starstruck\">...</div>, and call Starstruck() after it is in the page (for example in useEffect, or after DOMContentLoaded).");
    }

    // destroy() せずにもう一度呼ばれた時は、前の分のイベントやタイマーが残って二重に動くので、前の分を片付けてから作り直す
    // （スタイルを元に戻してから、このあとで元のスタイルを覚える必要があるので、一番初めに行う）
    if (Starstruck.initialized === true && Starstruck.prototype && typeof Starstruck.prototype.destroy === "function") {
        console.warn("Starstruck: Starstruck() was called again without calling destroy() on the previous one. The previous one has been destroyed automatically. Call destroy() when you leave the page, for example: useEffect(() => { const star = Starstruck(); return () => star.destroy() }, [])");
        Starstruck.prototype.destroy();
    }

    option = checkOptions(option);

    let body = document.getElementsByTagName("body")[0],
        container = document.getElementsByClassName("starstruck")[0],
        container_base = "position: fixed; ", // 擬似スクロールの時に、毎フレーム container へ付けるスタイル（位置の前に置く）
        window_width = parseInt(window.innerWidth),
        window_height = parseInt(window.innerHeight),
        container_width = container.clientWidth,
        container_height = parseInt(container.clientHeight),
        distance_max = Math.floor(container_height),
        container_scrollbar = null,
        scrollbar = {
            el: null,
            ratio: (window_height / container_height),
            width: 10,
            height: 0, // px単位の場合
            // height: ((window_height / container_height) * 100),// %の場合
            x: 0,
            y: 0,
            oldX: 0,
            oldY: 0,
            container_width: null,
            container_height: null,
            amount_move: 0
        },
        isSwipe = false, //スワイプしているか監視
        isBarDrag = false, // 自作スクロールバーをつまんで動かしているか
        state = false,
        key_axis = option.axis || "y",
        key_old_axis = "oldY",
        key_target_axis = "targetY",
        key_d_axis = "dy",
        key_a_axis = "ay",
        key_v_axis = "vy",
        key_t_l = "top", // top or left
        key_translate = "translateY",
        key_size = "height",
        navigation_view_docPos = "navigation_view_docY", // ドキュメント座標
        transform = null,
        instance = null, // このStarstruck()が返すオブジェクト（destroy()で自分だけを片付けるために使う）
        destroyed = false, // destroy()済みか
        listeners = [], // addEventで登録したイベント（destroy()でまとめて外す）
        touch_axis = null, // 今の指の動きで、x・y のどちらを読むか（向きが決まるまでは null）
        touch_samples = [], // ドラッグ中の指の位置と時刻 { t, pos }（離した時の慣性の速さの計算に使う）
        play_img_state = new WeakMap(), // playImgの画像の組ごとの状態（表示中のコマなど）
        template_cache = new Map(), // tween系の文字列を数値とそれ以外に分けた結果（文字列 → { segs, nums }）
        color_view = new WeakMap(), // tweenColor で要素ごとに前回書き込んだ区間 { view, start, end }（複数の区間で色をつなぐため）
        last_written = new WeakMap(), // tween系で要素ごとに前回書き込んだ値（同じ値を書き込み直さないため）
        tween_done = new WeakMap(), // tween系で、終わりの値を書き終えた組み合わせ（要素 → view → 種類）
        range_cache = new Map(), // start・end の文字列を読み取った結果（"top bottom" → { view, view_px, screen, screen_px }）
        frame_rects = null, // 1フレームの間だけ覚えておく要素の位置（要素 → DOMRect）。ハンドラの実行中だけ使う
        frame_scroll = null, // 1フレームの間だけ覚えておくスクロール位置
        measured_last = new Set(), // 前のフレームで位置を測った要素（次のフレームで、まとめて先に測る）
        measured_now = new Set(), // 今のフレームで位置を測った要素
        pinned = new Map(), // pin() で止めている要素 → { shift, rect, natural }
        flows = new Map(), // flow() で横に流している要素 → { stage, view, pos, distance, ... }
        flow_observer = null, // flow() の要素の大きさが変わったことを知るため
        inertia = option.touchmode === false && option.inertia === true, // 標準スクロールモードで、ホイールに慣性を付けるか
        native_pos = 0, // 標準スクロールの慣性で、最後に動かした後の実際の位置（ほかの方法で動いたかを見分ける）
        paused = false, // pause() で、利用者の操作によるスクロールを止めているか
        paused_style = null, // pause() で書き換える前の <html> のスタイル（標準スクロールモードだけ）
        reported = {}, // report() でもうコンソールに出したメッセージ（同じものは1回だけ出す）
        attach_fn_fired = new WeakMap(), // attachFn で実行済みの関数（view の要素 → 関数のソースの Set）
        failed_handlers = new WeakSet(), // エラーをもうコンソールに出したハンドラ（同じハンドラのエラーは1回だけ出す）
        resize_observer = null,
        added_horizontal_class = false, // bodyに is-horizontal を付けたか
        original_overscroll = null, // 書き換える前の <html> の overscroll-behavior-y（横スクロールの時だけ書き換える）
        original_style = { // 書き換える前のスタイル（destroy()で元に戻す）
            body: body.style.cssText,
            container: container.style.cssText
        },
        // 「視差効果を減らす」設定（OSの設定）。有効ならページ内移動をアニメーションさせずに一瞬で移動する
        reduce_motion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

    // 物理計算用変数・状態管理用変数 初期化
    Starstruck.initialized = true; // 初期化完了フラグ
    Starstruck.spring = option.spring || 1; // バネ運動の力
    Starstruck.speed = option.speed || 50; // ホイール1回で加える勢いの上限（px）。慣性で滑る分があるので、実際に進む量はこれより大きい
    Starstruck.speedScrollTo = option.speedScrollTo || 0.5; // スピード デフォルト 0-1
    Starstruck.friction = option.friction !== undefined ? option.friction : 0.9; // 摩擦 デフォルトは0.9。0なら慣性なし（以前は0を渡すと0.9になっていた）
    Starstruck.tick = option.tick || 16; // 基準のフレームの長さ（ミリ秒）。spring・friction などはこの長さ1回分あたりの値
    Starstruck.frameScale = 1; // 前のフレームからの経過時間が tick の何倍か（120Hzの画面なら約0.5）
    Starstruck.dx = 0; // 距離
    Starstruck.dy = 0; // 距離
    Starstruck.vx = 0; // 速度
    Starstruck.vy = 0; // 速度
    Starstruck.ax = 0; // 加速度
    Starstruck.ay = 0; // 加速度
    Starstruck.isNavigation = false; // ページ内ナビゲーションで移動するかどうか
    Starstruck.navigation_view_docX = 0; // ドキュメント座標
    Starstruck.navigation_view_docY = 0; // ドキュメント座標
    Starstruck.keepAlive = false; // ハンドラが次のフレームも必要としているか（playImgの再生中など）
    Starstruck.sizeDirty = true; // trueなら次のフレームでサイズを測り直す（初回・リサイズ時）

    Starstruck.touch = {
        startX: 0,
        startY: 0,
        oldX: 0,
        oldY: 0,
        x: 0,
        y: 0
    };

    Starstruck.scroll = {
        oldX: 0,
        oldY: 0,
        x: 0,
        y: 0,
        targetX: 0,
        targetY: 0
    };

    // 水平スクロールモードの場合キーを変更
    if (key_axis !== "y") {
        key_axis = "x";
        key_d_axis = "dx";
        key_a_axis = "ax";
        key_v_axis = "vx";
        key_old_axis = "oldX";
        key_target_axis = "targetX";
        key_t_l = "left"; // top or left
        key_size = "width";
        key_translate = "translateX";
        navigation_view_docPos = "navigation_view_docX"; // ドキュメント座標
    }

    //タッチでスクロールをシミュレートするか デフォルトはtrue
    if (option.touchmode === false) {
        Starstruck.touch_mode = false; // 標準スクロールモード
    } else {
        Starstruck.touch_mode = true; // 擬似スクロールモード
    }

    Starstruck.endPoint = null;



    if (Starstruck.touch_mode === true) {
        // すでにある場合削除して初期化
        if (document.querySelector('.starstruck-scrollbar__container')) {
            body.removeChild(document.querySelector('.starstruck-scrollbar__container'));
        }
        container_scrollbar = document.createElement("div");
        container_scrollbar.setAttribute("class", "starstruck-scrollbar__container");
        body.insertBefore(container_scrollbar, null); // 第2引数がnullだと末尾に追加になる

        // 擬似スクロールバー作成、追加
        scrollbar.el = document.createElement("div");
        scrollbar.el.setAttribute("class", "starstruck-scrollbar__bar");

        if (key_axis !== "y") {
            container_scrollbar.setAttribute("class", "starstruck-scrollbar__container is-horizontal");
            scrollbar.ratio = (window_width / container_width); //
            scrollbar[key_size] = Math.floor(window_width * scrollbar.ratio); // px単位の場合
        } else {
            scrollbar[key_size] = Math.floor(window_height * scrollbar.ratio); // px単位の場合
        }
        scrollbar.el.style.cssText = key_size + ":" + scrollbar[key_size] + "px; ";
        container_scrollbar.insertBefore(scrollbar.el, null);
    }






    Starstruck.fn = Starstruck.prototype = {
        // ここで登録したイベントは destroy() でまとめて外れる
        addEvent: function (el, event, fn, option) {
            if (el.addEventListener) {
                option ? el.addEventListener(event, fn, option) : el.addEventListener(event, fn, false);
                listeners.push({ el: el, event: event, fn: fn, option: option || false });
            } else if (el.attachEvent) {
                el.attachEvent('on' + event, fn);

            }
        },



        remEvent: function (el, event, fn) {
            if (el.removeEventListener) {
                for (let i = listeners.length - 1; i >= 0; i -= 1) {
                    let l = listeners[i];
                    if (l.el === el && l.event === event && l.fn === fn) {
                        el.removeEventListener(event, fn, l.option);
                        listeners.splice(i, 1);
                        return;
                    }
                }
                el.removeEventListener(event, fn, false);
            } else if (el.detachEvent) {
                el.detachEvent('on' + event, fn);
            }
        },



        /**
         * 後片付けをする。ページ（画面）を離れる時に呼ぶ。
         * タイマーを止め、addEventで登録したイベントを外し、スクロールバーを消し、bodyやコンテナのスタイルを元に戻す。
         * 呼んだ後は、もう一度 Starstruck() から作り直せる（ページを再読み込みしなくてよい）。
         * React の例: useEffect(() => { const star = init(); return () => star.destroy() }, [])
         */
        destroy: function destroy() {
            if (destroyed) return;
            destroyed = true;

            instance.timers.stop();
            instance.timers.q.length = 0;

            instance.resume(); // 止めたままなら、<html> のスタイルを戻す
            pinned.forEach(function (st, el) {
                el.style.removeProperty(instance.pinProperty());
            });
            pinned.clear();
            if (flow_observer) {
                flow_observer.disconnect();
                flow_observer = null;
            }
            flows.forEach(function (st, el) {
                el.style.removeProperty(instance.pinProperty());
                st.view.style[key_size] = st.original;
            });
            flows.clear();
            measured_last.clear();
            measured_now.clear();

            for (let i = 0; i < listeners.length; i += 1) {
                let l = listeners[i];
                l.el.removeEventListener(l.event, l.fn, l.option);
            }
            listeners.length = 0;

            if (resize_observer) {
                resize_observer.disconnect();
                resize_observer = null;
            }

            if (container_scrollbar && container_scrollbar.parentNode) {
                container_scrollbar.parentNode.removeChild(container_scrollbar);
            }

            body.style.cssText = original_style.body;
            container.style.cssText = original_style.container;
            if (added_horizontal_class) body.classList.remove("is-horizontal");
            if (original_overscroll !== null) document.documentElement.style.overscrollBehaviorY = original_overscroll;

            // すでに次の Starstruck() が作られている場合は、そちらの状態を消さない
            if (Starstruck.prototype === instance) {
                Starstruck.initialized = false;
                Starstruck.isNavigation = false;
                Starstruck.keepAlive = false;
                Starstruck.vx = 0;
                Starstruck.vy = 0;
            }
        },



        timers: {
            q: [], // 状態を記録 キュー
            timerID: 0, // 状態を記録
            running: false, // ハンドラを実行中か
            settle: 0, // 動きが止まった後に、あと何フレーム回すか

            add: function (fn) {
                if (destroyed) return;
                instance.timers.q.push(fn); // ハンドラを追加する関数
                instance.wake(); // 擬似スクロール中なら、追加したハンドラを一度は実行させる
            },

            lastTime: 0, // 前のフレームを描いた時刻（アイドルから起きた直後は0）

            // 画面の書き換えに合わせて呼ぶ（requestAnimationFrameがない環境ではsetTimeoutで代用）
            request: function (fn) {
                if (window.requestAnimationFrame) return window.requestAnimationFrame(fn);
                return setTimeout(function () { fn(Date.now()); }, Starstruck.tick);
            },

            cancel: function (id) {
                if (window.cancelAnimationFrame) {
                    window.cancelAnimationFrame(id);
                } else {
                    clearTimeout(id);
                }
            },

            /**
             * タイマを始動する関数
             * 動き（慣性・タッチ・ページ内移動・連番画像の再生など）がある間だけ、画面の書き換えごと（requestAnimationFrame）に回り、
             * 止まったら次を予約せずにアイドル状態になる。イベントが起きたら再び start() で起こす。
             * 画面の書き換えの間隔は端末によって違う（60Hz・120Hz・処理落ちなど）ので、前のフレームからの経過時間を
             * Starstruck.frameScale（基準のフレーム Starstruck.tick の何倍か）にして、動きの計算に使う。
             */
            start: function () {
                let timers = instance.timers;
                // 動きが止まった後も、少しだけ回して演出を確定させる。
                // 位置は各フレームの最初にまとめて測るので、演出でほかの演出の view が動いた時は、次のフレームで反映されるため
                // （ハンドラの中から呼ばれた時は数え直さない。数え直すと、いつまでも止まらないことがある）
                if (!timers.running) timers.settle = 2;
                if (destroyed || timers.timerID || timers.running) {
                    return; // すでに動いている
                }

                let runNext = function (now) {
                    let i = 0,
                        q = timers.q,
                        len = q.length;

                    // 経過時間を基準のフレームの何倍かにする。アイドルから起きた直後は1倍。
                    // タブを切り替えた後など、間が空きすぎた時に一気に動かないよう4倍までにする
                    if (typeof now !== "number") now = Date.now();
                    Starstruck.frameScale = timers.lastTime ? Math.min(4, Math.max(0, (now - timers.lastTime) / Starstruck.tick)) : 1;
                    timers.lastTime = now;

                    timers.timerID = 0;
                    timers.running = true;
                    instance.beginMeasure();
                    Starstruck.keepAlive = false; // ハンドラ（playImgなど）が次のフレームも必要なら true にする

                    try {
                        for (i; i < len; i += 1) {
                            let handler = q[i],
                                result;
                            // 1つのハンドラでエラーが起きても、ほかのハンドラとスクロールは止めない
                            // （止めると、次のフレームが予約されず、ページ全体のスクロールが止まったように見える）
                            try {
                                result = handler();
                            } catch (err) {
                                // 毎フレーム同じエラーが出続けるので、ハンドラごとに1回だけ出す。ハンドラは外さずに残す（あとで直ることもあるので）
                                if (!failed_handlers.has(handler)) {
                                    failed_handlers.add(handler);
                                    console.error("Starstruck: a scroll handler threw an error. The other handlers and scrolling keep running, but this handler fails on every frame until it is fixed. (Shown once per handler.)", err, handler);
                                }
                            }
                            if (result === false) {
                                q.splice(i, 1);
                                i -= 1;
                                len -= 1;
                            }
                        }
                    } finally {
                        timers.running = false;
                        instance.endMeasure();
                    }

                    // まだ動きがある時だけ次のフレームを予約する
                    let active = instance.isActive();
                    if (active) {
                        timers.settle = 2;
                    } else {
                        timers.settle -= 1;
                    }
                    if (!destroyed && len > 0 && (active || timers.settle >= 0)) {
                        timers.timerID = timers.request(runNext);
                    } else {
                        timers.lastTime = 0; // アイドルになるので、次に起きた時の経過時間に含めない
                    }
                };

                // イベントハンドラの中で重い処理をしないよう、次の画面の書き換えで実行する
                timers.timerID = timers.request(runNext);
            },

            stop: function () { // タイマを停止する関数
                if (instance.timers.timerID) instance.timers.cancel(instance.timers.timerID);
                instance.timers.timerID = 0;
                instance.timers.lastTime = 0;
            }
        },



        /**
         * 位置を測る処理をまとめる
         * 「測る → 書き込む → 測る → …」と交互に行うと、測るたびにブラウザがレイアウトを計算し直して、演出の数だけ重くなる。
         * そこで、最初に位置が必要になった時に、前のフレームで測った要素をすべて一度に測り、そのフレームの間は使い回す。
         * beginMeasure() で覚えた位置を捨てる（フレームの最初と、render() でページを動かした後に呼ぶ）
         */
        beginMeasure: function beginMeasure() {
            frame_rects = new Map();
            frame_scroll = null;
        },

        endMeasure: function endMeasure() {
            frame_rects = null; // ハンドラの外では、いつも今の位置を測る
            frame_scroll = null;
            let last = measured_last;
            measured_last = measured_now;
            measured_now = last;
            measured_now.clear();
        },

        getRect: function getRect(el) {
            if (!frame_rects) return el.getBoundingClientRect();

            measured_now.add(el);
            if (frame_rects.size === 0) {
                measured_last.forEach(function (known) {
                    if (known.isConnected) frame_rects.set(known, known.getBoundingClientRect());
                });
            }
            let rect = frame_rects.get(el);
            if (!rect) {
                rect = el.getBoundingClientRect();
                frame_rects.set(el, rect);
            }
            return rect;
        },

        // スクロール位置。標準スクロールモードでは、読むだけでもレイアウトの計算が起きることがあるので、1フレームに1回だけ読む
        getFrameScroll: function getFrameScroll() {
            if (!frame_rects) return instance.getPos()[key_axis];
            if (frame_scroll === null) frame_scroll = instance.getPos()[key_axis];
            return frame_scroll;
        },



        /**
         * 利用者の操作（ホイール・タッチ・ドラッグ・キー・スクロールバー）によるスクロールを止める。モーダルを開いた時などに使う
         * 動いている途中なら、その場で止まる。scrollToPos() とページ内リンクは、止めている間も動く。
         */
        pause: function pause() {
            if (paused || destroyed) return;
            paused = true;

            if (Starstruck.touch_mode !== true) {
                let html = document.documentElement,
                    pos = instance.getPos()[key_axis];
                paused_style = {
                    overflow: html.style.overflow,
                    gutter: html.style.scrollbarGutter
                };
                // スクロールバーが消えて中身が横にずれないよう、場所だけ残す
                if (window.innerWidth > html.clientWidth) html.style.scrollbarGutter = "stable";
                html.style.overflow = "hidden";
                window.scrollTo({ [key_t_l]: pos, behavior: "instant" }); // なめらかに移動している途中なら止める
                if (inertia) instance.syncNative();
                return;
            }

            isSwipe = false;
            isBarDrag = false;
            if (scrollbar.el) scrollbar.el.classList.remove("is-dragging");
            state = "touchend";
            touch_samples.length = 0;
            Starstruck.isNavigation = false;
            Starstruck[key_v_axis] = 0;
            Starstruck.scroll[key_axis] = Math.round(Starstruck.scroll[key_axis]);
            Starstruck.scroll[key_target_axis] = Starstruck.scroll[key_axis];
            instance.wake();
        },

        // pause() で止めたスクロールを再開する
        resume: function resume() {
            if (!paused) return;
            paused = false;
            if (paused_style) {
                document.documentElement.style.overflow = paused_style.overflow;
                document.documentElement.style.scrollbarGutter = paused_style.gutter || "";
                paused_style = null;
            }
        },

        // pause() で止めている間は true
        isPaused: function isPaused() {
            return paused;
        },



        /**
         * まだ次のフレームを描く必要があるか
         * @return {boolean} 動きが残っていれば true、止まっていれば false（タイマーを止めてアイドルにする）
         */
        isActive: function isActive() {
            // 標準スクロールモードでは、動きはブラウザが持っている。続ける必要があるのは連番画像の再生中などだけ
            if (Starstruck.touch_mode !== true) return Starstruck.keepAlive === true || (inertia && instance.isGliding());

            return isSwipe === true // タッチ・ドラッグ中
                || isBarDrag === true // スクロールバーをつまんで動かしている
                || Starstruck.isNavigation === true // ページ内リンクで移動中
                || Starstruck.keepAlive === true // 連番画像の再生中など、ハンドラが続行を求めている
                || Starstruck.sizeDirty === true // サイズの測り直しが残っている
                || Starstruck[key_v_axis] !== 0 // 慣性で動いている
                || Math.abs(Starstruck.scroll[key_target_axis] - Starstruck.scroll[key_axis]) >= 1; // 目標位置に着いていない
        },



        /**
         * 自作スクロールバーをつまんで（マウス・タッチ・ペン）動かせるようにする
         * バーを動かした量を、コンテンツのスクロール量に換算して反映する。
         */
        setScrollbarDrag: function setScrollbarDrag() {
            if (!scrollbar.el || !window.PointerEvent) return;

            let self = Starstruck.prototype,
                bar = scrollbar.el,
                key_client = key_axis !== "y" ? "clientX" : "clientY",
                start_pointer = 0, // つまんだ時のポインター位置
                start_scroll = 0; // つまんだ時のスクロール位置

            bar.style.touchAction = "none"; // バーの上ではブラウザ本来のスクロールやズームをさせない

            let onDown = function (e) {
                if (paused) return; // pause() で止めている
                if (e.button !== undefined && e.button !== 0) return; // 左ボタン以外は無視
                e.preventDefault(); // 文字選択や、それに続くmousedownなどを起こさない
                e.stopPropagation();

                isBarDrag = true;
                isSwipe = false; // コンテンツのドラッグとは同時に動かさない
                Starstruck.isNavigation = false; // ページ内リンクで移動中なら止める
                Starstruck[key_v_axis] = 0; // 慣性を止める
                start_pointer = e[key_client];
                start_scroll = Starstruck.scroll[key_axis];

                // バーの外に出ても追いかける（捕まえられない環境でもドラッグ自体は続ける）
                try {
                    if (bar.setPointerCapture) bar.setPointerCapture(e.pointerId);
                } catch (err) { /* 無視 */ }
                bar.classList.add("is-dragging");
                self.wake();
            };

            let onMove = function (e) {
                if (!isBarDrag) return;
                e.preventDefault();

                // バーが1px動く = コンテンツが (コンテンツの長さ / 画面の長さ) px 動く
                let window_size = key_axis !== "y" ? window_width : window_height,
                    container_size = key_axis !== "y" ? container_width : container_height,
                    next = start_scroll - (e[key_client] - start_pointer) * (container_size / window_size);

                // 端からはみ出さないようにする
                next = Math.min(0, Math.max(-distance_max, next));

                Starstruck.scroll[key_axis] = next;
                Starstruck.scroll[key_target_axis] = next; // 慣性で戻らないよう目標位置も合わせる
                Starstruck[key_v_axis] = 0;
                self.wake();
            };

            let onUp = function (e) {
                if (!isBarDrag) return;
                isBarDrag = false;
                if (bar.releasePointerCapture && bar.hasPointerCapture && bar.hasPointerCapture(e.pointerId)) {
                    bar.releasePointerCapture(e.pointerId);
                }
                bar.classList.remove("is-dragging");
                self.wake(); // 最後の位置を描画する
            };

            self.addEvent(bar, "pointerdown", onDown);
            self.addEvent(bar, "pointermove", onMove);
            self.addEvent(bar, "pointerup", onUp);
            self.addEvent(bar, "pointercancel", onUp);
        },



        /**
         * 指定した位置までスクロールする（ページ内リンクと同じ動きで移動する）
         * @param {number} pos ページの先頭（横スクロールでは左端）からの位置（px）
         */
        scrollToPos: function scrollToPos(pos) {
            // 標準スクロールモード（touchmode: false）では、ブラウザ本来のスクロールで移動する（慣性を付けた時は、下の計算で移動する）
            if (inertia && !instance.isGliding()) instance.syncNative();
            if (Starstruck.touch_mode !== true && !inertia) {
                window.scrollTo({
                    [key_t_l]: Math.max(0, pos),
                    behavior: reduce_motion && reduce_motion.matches ? "instant" : "smooth"
                });
                return;
            }

            Starstruck[navigation_view_docPos] = Math.min(distance_max, Math.max(0, pos));
            Starstruck.isNavigation = true;
            instance.wake();
        },



        /**
         * 今の表示位置（ページの先頭からのpx）。ページ内移動中なら移動先を返す。
         * キーを続けて押した時に、移動先からさらに進めるために使う。
         */
        getScrollGoal: function getScrollGoal() {
            return Starstruck.isNavigation === true ? Starstruck[navigation_view_docPos] : -Starstruck.scroll[key_axis];
        },



        /**
         * 画面の外にある範囲（getBoundingClientRectの値）を、画面内に入るまでスクロールする
         * 画面より大きい範囲は、移動しても入りきらないので何もしない
         */
        revealRect: function revealRect(rect) {
            let margin = 40, // 画面の端から少し離して表示する
                viewport = key_axis !== "y" ? window_width : window_height,
                start = rect[key_t_l],
                size = rect[key_size],
                current = -Starstruck.scroll[key_axis];

            if (size > viewport - margin * 2) return;
            if (start >= 0 && start + size <= viewport) return; // すでに画面内

            if (start < 0) {
                instance.scrollToPos(current + start - margin);
            } else {
                instance.scrollToPos(current + start + size - viewport + margin);
            }
        },



        /**
         * キーボードでスクロールする
         * ↑↓（横スクロールでは←→も）、PageUp / PageDown、Space / Shift+Space、Home / End
         */
        onKeyDown: function onKeyDown(e) {
            if (paused || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;

            let el = e.target,
                tag = el && el.tagName ? el.tagName.toLowerCase() : "";

            // 文字を入力する場所では、キー本来の動き（カーソル移動など）を優先する
            if (el && (el.isContentEditable || tag === "input" || tag === "textarea" || tag === "select")) return;

            let horizontal = key_axis !== "y",
                base = instance.getScrollGoal(),
                line = 40, // 矢印キー1回で進む量
                page = (horizontal ? window_width : window_height) * 0.9, // PageDownなどで進む量
                next = null;

            switch (e.key) {
                case "ArrowDown": next = base + line; break;
                case "ArrowUp": next = base - line; break;
                case "ArrowRight": if (horizontal) next = base + line; break;
                case "ArrowLeft": if (horizontal) next = base - line; break;
                case "PageDown": next = base + page; break;
                case "PageUp": next = base - page; break;
                case "Home": next = 0; break;
                case "End": next = distance_max; break;
                case " ":
                case "Spacebar":
                    // ボタンやリンクの上では、Spaceはそれを押す操作なのでスクロールしない
                    if (tag === "button" || tag === "a" || tag === "summary" || (el.getAttribute && el.getAttribute("role") === "button")) return;
                    next = e.shiftKey ? base - page : base + page;
                    break;
            }

            if (next === null) return;
            e.preventDefault();
            instance.scrollToPos(next);
        },



        /**
         * Tabキーでリンクなどにフォーカスが移った時、その要素が見えるようにスクロールする
         * マウスでクリックした時（:focus-visibleでない時）は動かさない
         */
        onFocusIn: function onFocusIn(e) {
            let el = e.target;
            if (!el || !el.getBoundingClientRect || !container.contains(el) || paused || isSwipe || isBarDrag) return;
            if (instance.findFlow(el)) return; // flow() の中は、flow() で付けたイベントで動かす
            try {
                if (!el.matches(":focus-visible")) return;
            } catch (err) { /* :focus-visible に未対応のブラウザでは常に動かす */ }
            instance.revealRect(el.getBoundingClientRect());
        },



        /**
         * 選択範囲が画面の外にある時、見えるようにスクロールする
         * ブラウザのページ内検索で、見つけた文字が選択された時（Firefoxや、Chromeで検索バーを閉じた時など）に効く
         */
        onSelectionChange: function onSelectionChange() {
            if (paused || isSwipe || isBarDrag || !window.getSelection) return;
            let sel = window.getSelection();
            if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;

            let range = sel.getRangeAt(0);
            if (!container.contains(range.commonAncestorContainer)) return;

            let rect = range.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) return;
            instance.revealRect(rect);
        },



        /**
         * アイドル状態のタイマーを起こす
         * スクロール・タッチ・リサイズなど、表示が変わるきっかけで呼ぶ
         */
        wake: function wake() {
            if (!destroyed && instance.timers.q.length > 0) {
                instance.timers.start();
            }
        },



        // タイマーやスクロールイベントで更新するsceneなどの呼び出しを一つにまとめた関数を渡す
        // モードによって自動的にタイマーかスクロールイベントか処理を切り替える
        init: function init(fn) {
            let self = Starstruck.prototype;
            transform = self.prefix("transform");

            // ブラウザがCSSプロパティを実装済みか判別
            let temporaryDom = document.createElement('div');
            temporaryDom.style.cssText = transform + ": translateY(0px);";
            let returnValue = temporaryDom.style.cssText;

            if (returnValue === "" || option.classic === true) {
                Starstruck.classic = true; // 擬似スクロールをtop or leftで再現する
            } else {
                Starstruck.classic = false; // デフォルトはfalseでtranslateを使う
            }

            if (key_axis === "x" && !body.classList.contains("is-horizontal")) {
                body.classList.add("is-horizontal");
                added_horizontal_class = true;
            }

            // 横スクロールでは、指を下に動かすと前に戻る。その時に、ブラウザが「下に引いて再読み込み」を始めないようにする
            if (key_axis === "x" && Starstruck.touch_mode === true && original_overscroll === null) {
                original_overscroll = document.documentElement.style.overscrollBehaviorY || "";
                document.documentElement.style.overscrollBehaviorY = "contain";
            }

            if (!init.setListener) {
                // 初回呼び出し時にタッチムーブイベントをセット
                // 標準スクロールモードでは、タッチやドラッグはブラウザに任せるので付けない
                if (Starstruck.touch_mode === true) {
                    self.addEvent(window, "touchmove", function (e) {
                        self.touchMove(e);
                    }, {
                        passive: true
                    });
                    self.addEvent(window, "mousemove", function (e) {
                        self.touchMove(e);
                    }, {
                        passive: true
                    });
                    self.addEvent(body, "selectstart", function (e) {
                        e = e || window.event;
                        // e.preventDefault();
                        // e.returnValue = false;
                    }, {
                        passive: true
                    });
                    self.addEvent(window, "touchstart", function (e) {
                        self.touchStart(e);
                        self.wake();
                    });
                    self.addEvent(window, "mousedown", function (e) {
                        self.touchStart(e);
                        self.wake();
                    });
                    self.addEvent(window, "touchend", function (e) {
                        self.throwAtTouchEnd(e);
                        self.wake(); // 指を離した後の慣性スクロールを動かす
                    });
                    // 横に送れるコード欄などでブラウザがスクロールを引き取ると、touchend の代わりに touchcancel が来る。
                    // ここで終わらせないと、ドラッグ中のままになり、タイマーが回り続ける
                    self.addEvent(window, "touchcancel", function (e) {
                        self.throwAtTouchEnd(e);
                        self.wake();
                    });
                    self.addEvent(window, "mouseup", function (e) {
                        self.throwAtTouchEnd(e);
                        self.wake();
                    });
                }
                self.addEvent(window, "resize", function () {
                    // その場で測り直すとスクロールバーの位置が一瞬消えるので、次のフレームでまとめて測り直す
                    Starstruck.sizeDirty = true;
                    self.wake();
                });
                // 画像の読み込みなどでコンテンツのサイズが変わった時も測り直す
                if (window.ResizeObserver) {
                    resize_observer = new ResizeObserver(function () {
                        Starstruck.sizeDirty = true;
                        self.wake();
                    });
                    resize_observer.observe(container);
                    if (inertia) resize_observer.observe(body); // コンテナの外の長さも計算に使うため
                }
                if (Starstruck.touch_mode === true) {
                    self.addEvent(window, "wheel", function (e) {
                        self.emulateScroll(e);
                        self.wake();
                    }, {
                        passive: true
                    });

                    // 自作スクロールバーをつまんで動かせるようにする
                    self.setScrollbarDrag();

                    // キーボード・Tabキーでのフォーカス・ページ内検索でもスクロールできるようにする
                    // option.keyboard: false でキーボード操作だけを止められる
                    if (option.keyboard !== false) {
                        self.addEvent(window, "keydown", function (e) {
                            self.onKeyDown(e);
                        });
                    }
                    self.addEvent(document, "focusin", function (e) {
                        self.onFocusIn(e);
                    });
                    self.addEvent(document, "selectionchange", function () {
                        self.onSelectionChange();
                    });
                }

                init.setListener = true;
            }

            // 擬似スクロールがオンならタイマーを起動する
            if (Starstruck.touch_mode === true) {
                self.timers.add(self.render);
                self.timers.add(fn);
                self.timers.start(); // タイマーを開始

                // ページ読み込み時にurlのhashをチェックしてスクロール移動する
                self.scrollToOnloaded();

            } else {
                // 標準スクロールモードでも同じタイマーで呼ぶ。最初の1回もここで呼ばれるので、スクロールする前から演出が反映される。
                // 連番画像の再生中は、スクロールしていなくても回り続ける
                self.timers.add(self.measureNative);
                if (inertia) {
                    self.timers.add(self.moveNative);
                    self.addEvent(window, "wheel", self.onNativeWheel, { passive: false });
                    // 利用者がほかの方法で動かし始めたら、慣性を止めて譲る
                    let yieldTo = function () {
                        if (instance.isGliding()) instance.syncNative();
                    };
                    self.addEvent(window, "touchstart", yieldTo, { passive: true });
                    self.addEvent(window, "mousedown", yieldTo, { passive: true });
                    self.addEvent(window, "keydown", function (e) {
                        if (/^(Arrow|Page|Home$|End$| $)/.test(e.key)) yieldTo();
                    });
                }
                self.timers.add(fn);
                self.timers.start();
                self.addEvent(window, "scroll", function () {
                    self.wake();
                }, {
                    passive: true
                });
            }
            // ローカルナビが必要な場合はライブラリ外で次のように設定する
            // ローカルナビゲーションにページ内スクロールを設定する
            // star.addLocalNav("js-nav__local", "click");
        },



        // スクロール中に計算する基準のビューポートの座標を返す関数
        getViewPos: function (view) {
            let pos = {
                x: Starstruck.prototype.getPos().x + view.getBoundingClientRect().left,
                y: Starstruck.prototype.getPos().y + view.getBoundingClientRect().top
            };
            return pos;
        },



        getPos: function getPos() {
            this.pos = {
                x: null,
                y: null
            };

            if (Starstruck.touch_mode === true) {
                this.pos.x = Starstruck.scroll.x;
                this.pos.y = Starstruck.scroll.y;
            } else {
                this.pos.x = window.pageXOffset || 0;
                this.pos.y = window.pageYOffset || 0;
            }

            return this.pos;
        },



        /**
         * ホイールの回転量をpx単位で返す（下・右に回すとマイナス）
         * deltaMode（量の単位）が「行」や「ページ」の時はpxに直す。Firefoxはマウスホイールで「行」単位の小さい値（3など）を送ってくる。
         */
        getDelta: function getDelta(e) {
            if (!e) {
                e = window.event; // for legacy IE
            }

            let delta;

            if (typeof e.deltaY === "number") {
                delta = e.deltaY;

                // 横スクロールモードでは、トラックパッドなどの横向きの動き（deltaX）の方が大きければそれを使う
                if (key_axis !== "y" && Math.abs(e.deltaX || 0) > Math.abs(delta)) {
                    delta = e.deltaX;
                }

                if (e.deltaMode === 1) {
                    delta *= 16; // 1行 = 16px として換算する
                } else if (e.deltaMode === 2) {
                    delta *= key_axis !== "y" ? window_width : window_height; // 1ページ = 画面の長さ
                }

                delta = -delta;
            } else {
                // 古いブラウザ
                delta = e.wheelDelta ? e.wheelDelta : -(e.detail);
            }

            getDelta.delta = delta;
            return delta;
        },



        getTouch: function getTouch(e) {
            e = e || window.event;
            let x, y;

            if (e.type.match("mouse")) {
                // マウスイベントの場合
                x = e.clientX;
                y = e.clientY;
            } else if (e.type.match("touch")) {
                // タッチイベントの場合
                x = e.changedTouches[0].clientX;
                y = e.changedTouches[0].clientY;
            }

            return {
                x: Math.floor(x),
                y: Math.floor(y)
            };
        },



        /**
         * ホイールやタッチの動きを、中でスクロールできる要素（コード欄・長いメニュー・textarea など）が受け取るか
         * 受け取る時は、ページのほうは動かさない。その要素が端まで来ていたら、ページを動かす。
         * CSS の overscroll-behavior が contain / none の要素では、端まで来てもページを動かさない（ブラウザ本来の動きと同じ）
         * @param {Element} target イベントが起きた要素
         * @param {number} dx 右に進む向きがプラス
         * @param {number} dy 下に進む向きがプラス
         */
        isNestedScroll: function isNestedScroll(target, dx, dy) {
            let vertical = Math.abs(dy) >= Math.abs(dx),
                delta = vertical ? dy : dx,
                el = target && target.nodeType === 1 ? target : target && target.parentElement;
            if (!delta) return false;

            for (; el && el !== body && el !== document.documentElement; el = el.parentElement) {
                if (el === container) continue; // ページそのもの（ライブラリが動かしている）
                let max = vertical ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
                if (max < 1) continue; // はみ出していない

                let css = window.getComputedStyle(el),
                    overflow = vertical ? css.overflowY : css.overflowX;
                if (overflow !== "auto" && overflow !== "scroll") continue;

                // 右から左に書くページでは scrollLeft がマイナスになるので、絶対値ではなく「まだ動けるか」で見る
                let pos = vertical ? el.scrollTop : el.scrollLeft,
                    min = !vertical && css.direction === "rtl" ? -max : 0;
                if (delta > 0 ? pos < min + max - 1 : pos > min + 1) return true;

                let chain = vertical ? css.overscrollBehaviorY : css.overscrollBehaviorX;
                if (chain === "contain" || chain === "none") return true;
            }
            return false;
        },



        touchStart: function (e) {
            e = e || window.event;
            if (e.type === "mousedown" && e.button !== 0) return; // 右ボタン・中ボタンではドラッグを始めない
            if (paused) return; // pause() で止めている
            if (isBarDrag) return; // スクロールバーをつまんでいる時はコンテンツのドラッグを始めない
            let getTouch = this.getTouch(e);

            // タッチ開始
            isSwipe = true; // スワイプ中のフラグ
            Starstruck.touch.startX = getTouch.x;
            Starstruck.touch.oldX = getTouch.x;
            Starstruck.touch.startY = getTouch.y;
            Starstruck.touch.oldY = getTouch.y;

            Starstruck.vy = 0;
            Starstruck.vx = 0;

            // 指を離した時の慣性の速さを計算するため、指の位置と時刻を記録していく
            touch_axis = null;
            touch_samples.length = 0;
            touch_samples.push({ t: this.now(), pos: getTouch[key_axis] });

            state = "touchstart";
        },



        // 時刻（ミリ秒）。performance.now() がない環境では Date.now() を使う
        now: function now() {
            return window.performance && performance.now ? performance.now() : Date.now();
        },



        /**
         * 指を離した時の慣性の速さ（基準のフレーム1回あたりのpx）を計算する
         * 最後の1回分の移動量だけを使うと、指の動きが1回飛んだだけで遠くまで滑ってしまうので、
         * 直前 sample_ms ミリ秒の平均の速さを使う。離す直前に指を止めていた時は滑らせない。
         */
        getReleaseVelocity: function getReleaseVelocity() {
            let sample_ms = 100, // 平均を取る時間
                still_ms = 50, // これより長く指が止まっていたら、慣性なしにする
                max_v = 150, // 速すぎる値（タッチの誤検出など）を抑える上限
                now = instance.now(),
                last = touch_samples[touch_samples.length - 1],
                first = null;

            if (!last || now - last.t > still_ms) return 0;

            for (let i = touch_samples.length - 1; i >= 0; i -= 1) {
                if (last.t - touch_samples[i].t > sample_ms) break;
                first = touch_samples[i];
            }
            if (!first || last.t === first.t) return 0;

            let v = (last.pos - first.pos) / (last.t - first.t) * Starstruck.tick; // px/ms → 基準のフレーム1回あたりのpx
            return Math.max(-max_v, Math.min(max_v, v));
        },



        /**
         * 今の指の動きで、x・y のどちらを読むかを返す（まだ向きが決まらない時は null）
         * 横スクロールでは、指を縦に動かしても進める（上に動かすと先へ、下に動かすと前へ）。ホイールの縦の動きで横に進むのと同じ
         * 動き始めの向きで決めて、指を離すまで変えない。マウスのドラッグと、縦スクロールでは、いつもスクロールの向きを読む
         */
        getTouchAxis: function getTouchAxis(e, getTouch) {
            let slop = 4; // これより小さい動き（px）では、まだ向きを決めない
            if (touch_axis !== null) return touch_axis;
            if (key_axis === "y" || e.type !== "touchmove") {
                touch_axis = key_axis;
                return touch_axis;
            }

            let dx = Math.abs(getTouch.x - Starstruck.touch.startX),
                dy = Math.abs(getTouch.y - Starstruck.touch.startY);
            if (Math.max(dx, dy) < slop) return null;

            touch_axis = dy > dx ? "y" : "x";
            if (touch_axis === "y") {
                // 離した時の速さを縦の動きで計算するため、指を置いた時の記録を縦の位置に置き換える
                touch_samples.length = Math.min(1, touch_samples.length);
                if (touch_samples[0]) touch_samples[0].pos = Starstruck.touch.startY;
            }
            return touch_axis;
        },



        touchMove: function (e) {
            e = e || window.event;
            // e.preventDefault(); // デフォルトのスクロール動作をキャンセル
            e.cancelBubble = true;
            e.stopPropagation();
            let self = this;

            if (state === "touchstart") {
                // 指の動き始めの向きで、中でスクロールできる要素に任せるかを決める（指を上に動かすと下に進むので、向きは逆）
                if (e.type === "touchmove") {
                    let start = self.getTouch(e);
                    if (self.isNestedScroll(e.target, Starstruck.touch.startX - start.x, Starstruck.touch.startY - start.y)) {
                        isSwipe = false;
                        state = "touchend";
                        touch_samples.length = 0;
                        return;
                    }
                }
                state = "touchmove";
            } else if (state === "touchmove") {
                let getTouch = self.getTouch(e),
                    axis = self.getTouchAxis(e, getTouch);
                if (axis === null) return; // 向きが決まった時に、ここまでの分もまとめて動かす

                let old = axis === "x" ? Starstruck.touch.oldX : Starstruck.touch.oldY;

                Starstruck.scroll[key_target_axis] = Starstruck.scroll[key_axis] + (getTouch[axis] - old);

                // 指の位置と時刻を記録する（古いものは捨てる）
                touch_samples.push({ t: self.now(), pos: getTouch[axis] });
                if (touch_samples.length > 20) touch_samples.shift();

                self.wake(); // ドラッグ中なのでタイマーを動かす

                Starstruck.scroll[key_axis] = Starstruck.scroll[key_target_axis]; // タッチムーブ時はそのまま代入

                // 次の呼び出しで使えるよう値を更新
                Starstruck.touch.oldX = Math.round(getTouch.x);
                Starstruck.touch.oldY = Math.round(getTouch.y);
            }
        },



        throwAtTouchEnd: function _throwAtTouchEnd(e) {
            e = e || window.event;
            // コンテンツのドラッグが始まっていない時（スクロールバーをつまんでいた時など）は何もしない
            if (state !== "touchstart" && state !== "touchmove") return;
            // タッチが終わったのでリセットする
            let getTouch = this.getTouch(e);
            isSwipe = false; // スワイプ中のフラグ
            Starstruck.touch.x = getTouch.x;
            Starstruck.touch.y = getTouch.y;
            state = "touchend";

            // 直前の平均の速さで滑らせる（目標位置は今の位置にして、余分な力を加えない）
            Starstruck[key_v_axis] = instance.getReleaseVelocity();
            Starstruck.scroll[key_target_axis] = Starstruck.scroll[key_axis];
            touch_samples.length = 0;

            Starstruck.touch.oldX = Math.round(getTouch.x);
            Starstruck.touch.oldY = Math.round(getTouch.y);
        },



        prefix: function _prefix(cssProp) {
            if (!_prefix.prefix) {
                // UAを元に必要なベンダープレフィックスを見分ける。
                // 判別するのは最初だけで良いのでキャッシュする。
                _prefix.prefix = (/webkit/i).test(navigator.appVersion) ? '-webkit-' :
                    (/firefox/i).test(navigator.userAgent) ? '-moz-' :
                    (/trident/i).test(navigator.userAgent) ? '-ms-' :
                    'opera' in window ? '-O-' : '';
            }

            // ブラウザがCSSプロパティを実装済みか判別
            let supported = cssProp in document.createElement('div').style;
            if (supported) {
                return cssProp;
            } else {
                return _prefix.prefix + cssProp;
            }
        },



        /**
         * コンソールにメッセージを出す。スクロールのたびに呼ばれる処理から出すことが多いので、同じ key のものは1回だけ出す
         * @param {string} level "error" か "warn"
         * @param {string} key 同じ内容かどうかを見分けるキー
         * @param {string} message メッセージ（英語。先頭に "Starstruck: " を付けて出す）
         * @param {*} detail 一緒に出す値（省略可）
         */
        report: function report(level, key, message, detail) {
            if (reported[key]) return;
            reported[key] = true;
            let args = ["Starstruck: " + message];
            if (detail !== undefined) args.push(detail);
            (console[level] || console.log).apply(console, args);
        },



        // 位置を測れる要素か（getBoundingClientRect を持っているか）
        isElement: function isElement(value) {
            return !!value && typeof value.getBoundingClientRect === "function";
        },



        /**
         * obj の中の指定した名前（el, view など）が要素かどうか調べる
         * 要素でない時（セレクタの間違いで null など）はコンソールにエラーを出して false を返す。呼び出し側はその回の処理を飛ばす。
         * 調べずに進むと、ハンドラの中でエラーになって、そのフレームのほかの処理まで止まってしまうため
         * @param {string} method エラーに出すメソッド名
         * @param {object} obj メソッドに渡された設定
         * @param {array} names 調べる名前の配列
         */
        requireElements: function requireElements(method, obj, names) {
            if (!obj || typeof obj !== "object") {
                Starstruck.prototype.report("error", method + ":obj", method + "() expects an options object, but got " + String(obj) + ".");
                return false;
            }

            let ok = true;
            for (let i = 0; i < names.length; i += 1) {
                let name = names[i],
                    value = obj[name];
                if (Starstruck.prototype.isElement(value)) continue;

                ok = false;
                let got = value === null ? "null" : value === undefined ? "undefined" : "a " + (Object.prototype.toString.call(value).slice(8, -1));
                let hint = name === "view" && !Starstruck.prototype.endPoint
                    ? " If you are passing star.endPoint, call star.setEndPoint() first."
                    : " Check the selector, and make sure the element exists when the handler runs.";
                Starstruck.prototype.report("error", method + ":" + name, method + "(): \"" + name + "\" must be an element, but got " + got + "." + hint + " This call is skipped until it is fixed.", obj);
            }
            return ok;
        },



        attachClass: function (obj) {
            if (!this.requireElements("attachClass", obj, ["el", "view"])) return;
            // start・end が指定された時は、その範囲で切り替える
            if (obj.start !== undefined || obj.end !== undefined || this.getAxis(obj).cross) {
                let gaps = this.getGaps(obj.view, obj);
                obj.el.classList.toggle(obj.value, gaps.start >= 0 && !(obj.reset === true && gaps.end >= 0));
                return;
            }
            // スクロール値を取得
            let rect = this.getRect(obj.view);
            let scrollPos = this.getFrameScroll();
            let viewPos = Math.floor(scrollPos + rect[key_t_l]); // ビューポートの座標
            let size = rect[key_size]; // ビューポートの高さ

            // resetフラグがあった場合、ビューポート範囲を越えたらリセットする
            if (obj.reset === true && scrollPos >= Math.floor(viewPos + size)) {
                if (obj.el.classList.contains(obj.value)) {
                    obj.el.classList.remove(obj.value);
                }
            } else if (scrollPos >= viewPos) {
                if (!obj.el.classList.contains(obj.value)) {
                    obj.el.classList.add(obj.value);
                }
            } else {
                if (obj.el.classList.contains(obj.value)) {
                    obj.el.classList.remove(obj.value);
                }
            }
        },



        dettachClass: function (obj) {
            if (!this.requireElements("dettachClass", obj, ["el", "view"])) return;
            // start・end が指定された時は、その範囲で切り替える
            if (obj.start !== undefined || obj.end !== undefined || this.getAxis(obj).cross) {
                let gaps = this.getGaps(obj.view, obj);
                obj.el.classList.toggle(obj.value, !(gaps.start >= 0 && !(obj.reset === true && gaps.end >= 0)));
                return;
            }
            // スクロール値を取得
            let rect = this.getRect(obj.view);
            let scrollPos = this.getFrameScroll();
            let viewPos = scrollPos + rect[key_t_l]; // ビューポートの座標
            let size = rect[key_size]; // ビューポートの高さ

            // resetフラグがあった場合、ビューポート範囲を越えたらリセットする
            if (obj.reset === true && scrollPos > (viewPos + size)) {
                if (!obj.el.classList.contains(obj.value)) {
                    obj.el.classList.add(obj.value);
                }
            } else if (scrollPos > viewPos) {
                if (obj.el.classList.contains(obj.value)) {
                    obj.el.classList.remove(obj.value);
                }
            } else {
                if (!obj.el.classList.contains(obj.value)) {
                    obj.el.classList.add(obj.value);
                }
            }
        },



        // view の先頭が画面の先頭に来た時に、関数を1回だけ実行する
        // スクロールのたびに呼ばれ、fn も毎回作り直されることが多い（init の中で () => ... と書くなど）ので、
        // 「view の要素」と「関数の中身（ソースの文字列）」の組み合わせで、実行済みかを覚える
        // （以前はページ全体で1つの印だったので、attachFn を2か所で使うと2つ目が呼ばれなかった）
        attachFn: function _attachFn(obj) {
            if (!this.requireElements("attachFn", obj, ["view"])) return;
            if (typeof obj.fn !== "function") {
                this.report("error", "attachFn:fn", "attachFn(): \"fn\" must be a function. This call is skipped until it is fixed.", obj);
                return;
            }
            let fired = attach_fn_fired.get(obj.view);
            if (!fired) {
                fired = new Set();
                attach_fn_fired.set(obj.view, fired);
            }
            let key = String(obj.fn);
            if (fired.has(key)) return;

            let scrollPos = this.getFrameScroll(), // スクロール値を取得
                viewPos = Math.floor(scrollPos + this.getRect(obj.view)[key_t_l]), // ビューポートの座標
                reached = obj.start !== undefined || this.getAxis(obj).cross ? this.getGaps(obj.view, obj).start >= 0 : scrollPos >= viewPos;

            if (reached) {
                fired.add(key);
                obj.fn();
            }
        },



        updateSize: function () {
            // ウィンドウをfixedにしてスクロールバーが消えたのでサイズを再取得
            window_width = parseInt(window.innerWidth);
            window_height = parseInt(window.innerHeight);
            container_width = parseInt(container.clientWidth);
            container_height = parseInt(container.clientHeight);

            if (key_axis !== "y") {
                distance_max = Math.floor(container_width - window_width);
                scrollbar.ratio = (window_width / container_width);
                scrollbar[key_size] = Math.floor(window_width * scrollbar.ratio); // px単位の場合
            } else {
                distance_max = Math.floor(container_height - window_height);
                scrollbar.ratio = (window_height / container_height);
                scrollbar[key_size] = Math.floor(window_height * scrollbar.ratio); // px単位の場合
            }

            // cssTextごと上書きすると位置（position・transform）が消えてスクロールバーが点滅するので、サイズだけ変える
            // （標準スクロールモードでは、自作のスクロールバーがない）
            if (scrollbar.el) scrollbar.el.style[key_size] = scrollbar[key_size] + "px";

            // endPointの設定があれば更新する必要がある
            if (Starstruck.prototype.endPoint) Starstruck.prototype.setEndPoint();

            // 標準スクロールの慣性では、コンテナの外にあるヘッダーやフッターも含めて、ページ全体の長さで計算する
            if (inertia) {
                let html = document.documentElement;
                distance_max = key_axis !== "y" ? html.scrollWidth - html.clientWidth : html.scrollHeight - html.clientHeight;
            }
        },



        // 標準スクロールモードで、演出の前に呼ぶ。最初と、画面やコンテンツの大きさが変わった時だけ測り直す
        measureNative: function measureNative() {
            if (Starstruck.sizeDirty !== true) return;
            Starstruck.sizeDirty = false;
            Starstruck.prototype.updateSize();
            instance.beginMeasure();
        },



        // 慣性やページ内移動の計算を止めて、今の実際の位置に合わせる（標準スクロールの慣性用）
        syncNative: function syncNative() {
            native_pos = instance.getPos()[key_axis];
            Starstruck.isNavigation = false;
            Starstruck[key_v_axis] = 0;
            Starstruck.scroll[key_axis] = -native_pos;
            Starstruck.scroll[key_target_axis] = -native_pos;
        },

        // 慣性かページ内移動で動いている途中か（標準スクロールの慣性用）
        isGliding: function isGliding() {
            return Starstruck.isNavigation === true
                || Starstruck[key_v_axis] !== 0
                || Starstruck.scroll[key_target_axis] !== Starstruck.scroll[key_axis];
        },

        /**
         * 標準スクロールモードの慣性（option.inertia）。演出の前に呼ぶ
         * 擬似スクロールと同じ計算で位置を決めて、ブラウザ本来のスクロール位置を動かす
         */
        moveNative: function moveNative() {
            if (!instance.isGliding()) return;

            // 前のフレームの後に、ほかの理由で位置が動いた時（上の画像が読み込まれて、ブラウザが見た目を保つためにずらした時など）は、
            // その分だけ計算もずらして続ける。大きく動いた時は、ほかの操作で移動したと見て止める
            let moved = instance.getPos()[key_axis] - native_pos;
            if (Math.abs(moved) > (key_axis !== "y" ? window_width : window_height) / 2) {
                instance.syncNative();
                return;
            }
            if (Math.abs(moved) > 1) {
                Starstruck.scroll[key_axis] -= moved;
                Starstruck.scroll[key_target_axis] -= moved;
                Starstruck[navigation_view_docPos] += moved;
            }

            instance.advance();

            let next = -Starstruck.scroll[key_axis];
            // behavior を指定しないと、CSS の scroll-behavior: smooth と重なって、動きが遅れる
            window.scrollTo({ [key_t_l]: next, behavior: "instant" });
            native_pos = instance.getPos()[key_axis];
            // 端に着いて、それ以上進めなかった
            if (Math.abs(native_pos - next) > 1) instance.syncNative();
            instance.beginMeasure(); // ページを動かしたので、位置を測り直させる
        },

        // 標準スクロールモードの慣性で、ホイールを受け取る
        onNativeWheel: function onNativeWheel(e) {
            // 次の時は、ブラウザ本来の動きに任せる
            //   止めている間、拡大・縮小、ほかのスクリプトが使った時、中でスクロールできる要素の上、「視差効果を減らす」設定が有効な時
            if (paused || !e.cancelable || e.ctrlKey || e.shiftKey || e.defaultPrevented) return;
            if (reduce_motion && reduce_motion.matches) return;
            if (key_axis === "y" && Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // 横向きの操作（「戻る」のスワイプなど）
            if (instance.isNestedScroll(e.target, e.deltaX || 0, e.deltaY || 0)) return;

            let delta = instance.getDelta(e), // 下に回すとマイナス
                pos = instance.getPos()[key_axis];
            if (delta === 0) return;
            if (!instance.isGliding()) {
                instance.syncNative(); // キーやスクロールバーで動いた後かもしれないので、今の位置から始める
                // もう端にいる時は、受け取らない（iframe の外側のページを動かせるように）
                if (delta > 0 ? pos <= 0 : pos >= distance_max - 1) return;
            }

            e.preventDefault();
            Starstruck.isNavigation = false; // ページ内リンクで移動中なら、ホイールを優先する
            Starstruck.scroll[key_target_axis] = Starstruck.scroll[key_axis] + Math.sign(delta) * Math.min(Starstruck.speed, Math.abs(delta));
            instance.wake();
        },



        /**
         * 慣性とページ内移動の計算を1フレーム分進めて、Starstruck.scroll を更新する（画面にはまだ反映しない）
         * 擬似スクロール（render）と、標準スクロールの慣性（moveNative）で共通に使う
         */
        advance: function advance() {
            let frame_scale_total = Starstruck.frameScale; // 前のフレームからの経過時間（基準のフレームの何倍か）

            // 経過時間が基準のフレームより長い時（処理落ち・低いリフレッシュレート）は、
            // 基準のフレーム以下の長さに分けて計算する。まとめて計算すると摩擦が効きすぎて、ページ内移動がなかなか終わらないため
            let steps = Math.max(1, Math.ceil(frame_scale_total - 0.001));
            for (let step = 0; step < steps; step += 1) {
                let frame_scale = frame_scale_total / steps; // この1回で進める時間（基準のフレームの何倍か）

                // ナビゲーションフラグが立っていて距離が0でなければページ内移動を計算する
                if (Starstruck.isNavigation === true) {
                    // 移動先が端より先にあると、端で止められても移動先を目指し続けて終わらないので、端までにする
                    Starstruck.scroll[key_target_axis] = -Math.min(distance_max, Math.max(0, Starstruck[navigation_view_docPos]));

                    // 「視差効果を減らす」設定が有効なら、アニメーションせずに一瞬で移動する
                    if (reduce_motion && reduce_motion.matches) {
                        Starstruck.scroll[key_axis] = Starstruck.scroll[key_target_axis];
                    }

                    // dx or dy
                    Starstruck[key_d_axis] = Math.floor(Starstruck.scroll[key_target_axis] - Starstruck.scroll[key_axis]);

                    // 加速度を求める ax or ay
                    Starstruck[key_a_axis] = Starstruck[key_d_axis] * Starstruck.speedScrollTo;

                    // vx or vy（加速度は経過時間の分だけ効かせる）
                    Starstruck[key_v_axis] += Starstruck[key_a_axis] * frame_scale;

                    // 慣性スクロールのための摩擦 これが大きいとバネ運動になってしまう
                    // 基準のフレーム1回で0.25倍なので、経過時間が k 倍なら 0.25 の k 乗倍にする
                    Starstruck[key_v_axis] *= Math.pow(0.25, frame_scale);

                    Starstruck.scroll[key_axis] += Starstruck[key_v_axis] * frame_scale; // これで動く

                    if (Math.abs(Starstruck[key_v_axis]) <= 1) {
                        Starstruck.scroll[key_axis] = Math.floor(Starstruck.scroll[key_target_axis]);
                        Starstruck[key_v_axis] = 0;
                        Starstruck.isNavigation = false;
                        Starstruck.scroll[key_target_axis] = Starstruck.scroll[key_axis];
                    }
                } else if (isSwipe === true || isBarDrag === true) {
                    // ドラッグ中は指（ポインター）の位置にそのまま合わせるので、慣性は計算しない
                    // （慣性の速さは指を離した時に throwAtTouchEnd で計算する）
                    Starstruck[key_v_axis] = 0;
                    Starstruck.scroll[key_target_axis] = Starstruck.scroll[key_axis];
                } else {
                    // dx or dy
                    Starstruck[key_d_axis] = Math.floor(Starstruck.scroll[key_target_axis] - Starstruck.scroll[key_axis]);

                    // 加速度を求める ax or ay
                    Starstruck[key_a_axis] = Starstruck[key_d_axis] * Starstruck.spring;

                    // vx or vy
                    // ホイールなどで目標位置がずれた分を、その瞬間に速度として加える（毎フレーム目標位置をリセットするので、一度きりの力）
                    Starstruck[key_v_axis] += Starstruck[key_a_axis];

                    // 慣性スクロールのための摩擦
                    // 基準のフレーム1回で friction 倍なので、経過時間が k 倍なら friction の k 乗倍にする
                    Starstruck[key_v_axis] *= Math.pow(Starstruck.friction, frame_scale);

                    // 速度は「基準のフレーム1回あたりの移動量」なので、経過時間の分だけ動かす
                    Starstruck.scroll[key_axis] += Starstruck[key_v_axis] * frame_scale; // これで動く

                    // 動き続けないように速度を0にする
                    if (Math.abs(Starstruck[key_v_axis]) <= 1) {
                        Starstruck[key_v_axis] = 0;
                        Starstruck.isNavigation = false;
                        Starstruck.scroll[key_axis] = Math.round(Starstruck.scroll[key_axis]); // 止まる位置は整数のpxにする
                    }
                    Starstruck.scroll[key_target_axis] = Starstruck.scroll[key_axis];
                }
            }
        },



        render: function render() {
            // アニメーションをレンダリングするメソッド
            let self = Starstruck.prototype; // 関数呼び出しで渡すために変数に保存

            // 初めて呼び出した場合スタイルを設定
            if (!render.setStyle && Starstruck.touch_mode === true) {

                body.style.cssText = "overflow: hidden;";
                Starstruck.scroll[key_axis] = 0;

                if (Starstruck.classic !== true) {
                    container.style.cssText = container_base + transform + ":" + key_translate + "(" + 0 + "px);";
                } else {
                    container.style.cssText = container_base + key_t_l + ":" + 0 + "px;";
                }

                render.setStyle = true;
            }

            // 初回・リサイズ時・コンテンツのサイズが変わった時だけサイズを再取得する
            // （毎フレーム測り直すと、止まっている間も描画が続いてしまうため）
            if (Starstruck.sizeDirty === true) {
                Starstruck.sizeDirty = false;
                self.updateSize();
            }

            self.advance();

            // スクロールバーの位置
            if (key_axis !== "y") {
                scrollbar.amount_move = window_width * (Starstruck.scroll[key_axis] / container_width);
            } else {
                scrollbar.amount_move = window_height * (Starstruck.scroll[key_axis] / container_height);
            }

            // 全体のスクロール位置を更新
            if (Starstruck.classic !== true) {
                container.style.cssText = container_base + transform + ":" + key_translate + "(" + Math.floor(Starstruck.scroll[key_axis]) + "px);";
                scrollbar.el.style.cssText += "position: fixed; " + transform + ":" + key_translate + "(" + (-scrollbar.amount_move) + "px);";
            } else {
                container.style.cssText = container_base + key_t_l + ":" + Math.floor(Starstruck.scroll[key_axis]) + "px;";
                scrollbar.el.style.cssText += "position: fixed; " + key_t_l + ":" + -scrollbar.amount_move + "px;";
            }

            // 一番下までスクロールした時
            if (Starstruck.scroll[key_axis] < -distance_max) {
                if (Starstruck.classic !== true) {
                    container.style.cssText = container_base + transform + ":" + key_translate + "(" + -distance_max + "px);";
                } else {
                    container.style.cssText = container_base + key_t_l + ":" + -distance_max + "px;";
                }

                Starstruck[key_v_axis] = 0; // 速度をなくす

                Starstruck.scroll[key_axis] = -distance_max;
                // 目標位置も端に合わせる。合わせないと端の外を目指して毎フレーム動こうとし続け、止まらなくなる
                Starstruck.scroll[key_target_axis] = -distance_max;
            }

            // 一番上までスクロールした時
            if (Starstruck.scroll[key_axis] > 0) {
                Starstruck.scroll[key_axis] = 0;
                Starstruck.scroll[key_target_axis] = 0; // 目標位置も端に合わせる

                if (Starstruck.classic !== true) {
                    container.style.cssText = container_base + transform + ":" + key_translate + "(" + 0 + "px);";
                    scrollbar.el.style.cssText += "position: fixed; " + transform + ":" + key_translate + "(" + 0 + "px);";
                } else {
                    container.style.cssText = container_base + key_t_l + ":" + 0 + "px;";
                    scrollbar.el.style.cssText += "position: fixed; " + key_t_l + ":" + 0 + "px;";
                }

                Starstruck[key_v_axis] = 0; // 速度をなくす
            }

            self.beginMeasure(); // ページを動かしたので、位置を測り直させる
        },



        emulateScroll: function _emulateScroll(e) {
            e = e || window.event; //for legacy IE
            // Ctrl＋ホイール（トラックパッドのピンチも同じ）は、ブラウザの拡大・縮小なので動かさない
            // 地図など、ほかのスクリプトがホイールを使った時（preventDefault）も動かさない
            if (paused || e.ctrlKey || e.defaultPrevented) return;
            if (this.isNestedScroll(e.target, e.deltaX || 0, e.deltaY || 0)) return;
            // e.preventDefault(); // デフォルトのスクロール動作をキャンセル
            e.cancelBubble = true;
            e.stopPropagation();
            let self = this;

            if (e.type == "wheel") {
                let delta = this.getDelta(e);

                this.speed = Math.min(Starstruck.speed, Math.abs(delta));

                // pcでスクロールされた時
                if (delta < 0) {
                    // 下にスクロールした場合の処理
                    Starstruck.scroll[key_target_axis] = (Starstruck.scroll[key_axis] + -this.speed);
                } else if (delta > 0) {
                    // 上にスクロールした場合の処理
                    if (Starstruck.scroll[key_axis] >= -distance_max && Starstruck.scroll[key_axis] !== 0) {
                        Starstruck.scroll[key_target_axis] = (Starstruck.scroll[key_axis] + this.speed);
                    }
                }
            }
        },



        /**
         * イージング関数の一覧
         * 進捗率 t（0〜1）を受け取り、補正した進捗率（t=0 で 0、t=1 で 1）を返す。
         * 加速するカーブ（In）だけを数式で定義し、Out / InOut は In を反転・合成して作る。
         * 例: "easeInCubic", "easeOutSine", "easeInOutExpo", "easeOutBounce", "linear"
         */
        easing: (function () {
            /**
             * 跳ねるボールの動き（Bounce の Out）。落ちて床（値 1）に着いたあと、だんだん低く3回跳ねて止まる
             * 床で跳ね返る時の速さを毎回 rebound 倍にすると、跳ねる高さは rebound² 倍、跳ねている時間は rebound 倍になる。
             * 最初に落ちる時間を 1 として、全部の時間（1 + 2 × (r + r² + r³)）が 1 になるように t を伸ばす。
             * 落ちている間と跳ねている間は、それぞれ放物線（重力で動く物の高さ）になる。
             */
            let rebound = 0.5, // 跳ね返る時の速さの割合
                bounces = 3, // 跳ねる回数
                bounce_total = 1; // 全部の時間（最初に落ちる時間を 1 とした長さ）
            for (let i = 1; i <= bounces; i += 1) {
                bounce_total += 2 * Math.pow(rebound, i);
            }
            let bounceOut = function (t) {
                let s = t * bounce_total; // 最初に落ちる時間を 1 とした時の経過時間
                if (s < 1) return s * s; // 最初の落下：値 0 から床（1）まで
                let start = 1; // 今の跳ねが始まる時間
                for (let i = 1; i <= bounces; i += 1) {
                    let half = Math.pow(rebound, i), // 跳ねて一番高い所に着くまでの時間
                        center = start + half; // 一番高い所に着く時間
                    if (s <= start + half * 2 || i === bounces) {
                        let u = (s - center) / half; // -1（床を離れる時）〜 1（床に戻る時）
                        return 1 - Math.pow(rebound, i * 2) * (1 - u * u);
                    }
                    start += half * 2;
                }
                return 1;
            };

            // 加速するカーブ（In）の定義
            let curves = {
                Quad: function (t) { return Math.pow(t, 2); }, // 2次関数
                Cubic: function (t) { return Math.pow(t, 3); }, // 3次関数
                Quart: function (t) { return Math.pow(t, 4); }, // 4次関数
                Quint: function (t) { return Math.pow(t, 5); }, // 5次関数
                Sine: function (t) { return 1 - Math.cos(t * Math.PI / 2); }, // 余弦の1/4周期
                Expo: function (t) { return (Math.pow(2, 10 * t) - 1) / 1023; }, // 指数関数を0〜1に正規化
                Circ: function (t) { return 1 - Math.sqrt(1 - t * t); }, // 円の1/4
                Bounce: function (t) { return 1 - bounceOut(1 - t); } // 跳ねるボール（Out を反転させて In にする）
            };
            let list = {
                linear: function (t) { return t; }
            };

            Object.keys(curves).forEach(function (name) {
                let easeIn = curves[name];

                // In: 最初はゆっくり、だんだん速く
                list["easeIn" + name] = easeIn;

                // Out: In を時間・値ともに反転させたもの（最初は速く、だんだんゆっくり）
                list["easeOut" + name] = function (t) {
                    return 1 - easeIn(1 - t);
                };

                // InOut: 前半を In、後半を Out にして半分ずつつなげたもの
                list["easeInOut" + name] = function (t) {
                    return t < 0.5 ? easeIn(t * 2) / 2 : 1 - easeIn((1 - t) * 2) / 2;
                };
            });

            return list;
        })(),



        /**
         * イージングの指定からイージング関数を取得する
         * @param {string|function} easing イージング名（easingの一覧のキー）か、t を受け取って値を返す関数
         * @return {function} イージング関数。指定がない・見つからない場合は linear
         */
        getEasing: function getEasing(easing) {
            if (typeof easing === "function") return easing;
            if (typeof easing === "string" && Starstruck.prototype.easing[easing]) {
                return Starstruck.prototype.easing[easing];
            }
            // スクロールのたびに呼ばれるので、同じ名前の警告は1回だけ出す
            if (easing !== undefined && easing !== null) {
                Starstruck.prototype.report("warn", "easing:" + easing, "easing \"" + easing + "\" was not found, so \"linear\" is used instead. Available: " + Object.keys(Starstruck.prototype.easing).join(", ") + ".");
            }
            return Starstruck.prototype.easing.linear;
        },



        /**
         * tween系で使う、数値を含む文字列（"top: 0px;" や SVG の d 属性など）を、
         * 数値以外の部分（segs）と数値（nums）に分けたものを返す。
         * 同じ文字列は毎フレーム渡されるので、分けた結果を覚えておき、正規表現での分割を毎回しないようにする。
         */
        parseTemplate: function parseTemplate(str) {
            str = String(str);
            let parsed = template_cache.get(str);
            if (parsed) return parsed;

            // 文字列の中の数字は、すべて数値として扱う（決め打ちの例外は設けない）。
            // 数値として扱わない数字は、使う人が前に「\」を付ける（例: "translate\3d("）。「\」は出力しない。
            //   \ + 数字かピリオドの並び … その並びをそのまま文字として出す（"\12" → "12"）
            //   \\                       … 「\」を1つ出す
            //   \ + そのほかの文字        … 「\」も含めてそのまま出す
            // 数値は、マイナスが付いていても良く、小数（"0.5"、".5"）でも良い。
            let token = /\\(\\|[\d.]+)?|-?\d*\.?\d+/g,
                segs = [],
                nums = [],
                seg = "",
                last = 0,
                m;
            while ((m = token.exec(str)) !== null) {
                seg += str.slice(last, m.index);
                last = token.lastIndex;
                if (m[0].charAt(0) === "\\") {
                    // エスケープ。後ろに数字や「\」がなければ「\」をそのまま残す
                    seg += m[1] === undefined ? "\\" : m[1];
                } else {
                    segs.push(seg);
                    nums.push(+m[0]); // 数値に型変換しておく
                    seg = "";
                }
            }
            segs.push(seg + str.slice(last));
            parsed = { segs: segs, nums: nums, shape: segs.join("#") }; // shape は、数値を除いた形（どの演出かを見分けるのに使う）

            // fromに getPos() の値を入れるなど、毎回違う文字列を渡す使い方もあるので、覚える数に上限を設ける
            if (template_cache.size >= 200) template_cache.clear();
            template_cache.set(str, parsed);
            return parsed;
        },



        /**
         * 分けておいた文字列の数値を、進捗率に合わせて from から to へ変化させた文字列を作る
         * @param {object} parsed parseTemplate() の戻り値
         * @param {array} to 終了値の配列
         * @param {number} eased イージングで補正した進捗率
         * @param {number} speed 計算した値をこの数で割る
         * @param {boolean} roundOff trueなら小数点以下を丸める
         */
        buildTemplate: function buildTemplate(parsed, to, eased, speed, roundOff) {
            let txt = "",
                len = to.length,
                num;

            for (let i = 0; i < len; i += 1) {
                txt += parsed.segs[i];
                num = ((+to[i]) - parsed.nums[i]) * eased + parsed.nums[i];
                num /= speed;

                // roundOffがtrueなら小数点以下を丸める
                // rgb()など小数点がある数値では動作しないプロパティの操作時に使用する
                txt += roundOff === true ? Math.round(num) : num;

                if (i === len - 1) {
                    txt += parsed.segs[i + 1];
                }
            }
            return txt;
        },



        /**
         * viewの中でのスクロールの進捗率（viewの先頭が画面の先頭に来た時0、viewの終わりが画面の先頭に来た時1）
         * 位置を測る（getBoundingClientRect）のは1回だけにする
         */
        getProgress: function getProgress(view, range) {
            let axis = this.getAxis(range);
            if (range && (range.start !== undefined || range.end !== undefined)) {
                let gaps = this.getGaps(view, range),
                    length = gaps.start - gaps.end; // 0 から 1 までに進む距離
                if (length > 0) return gaps.start / length;
                // 終了位置が開始位置より前にある時は、開始位置で切り替わるだけにする
                this.report("warn", "range:order:" + range.start + ":" + range.end, "\"end\" (" + JSON.stringify(range.end === undefined ? "bottom top" : range.end) + ") comes before \"start\" (" + JSON.stringify(range.start === undefined ? "top top" : range.start) + ") for this view, so the progress jumps from 0 to 1.", view);
                return gaps.start >= 0 ? 1 : 0;
            }
            let rect = this.getRect(view);
            return -rect[axis.pos] / rect[axis.size];
        },



        /**
         * 進み具合を、縦（y）と横（x）のどちらの位置で決めるか。axis を省略した時は、ページのスクロールの向き
         * cross は、ページのスクロールと違う向きか（flow() で流している中の要素など）
         */
        getAxis: function getAxis(range) {
            let name = range ? range.axis : undefined;
            if (name !== undefined && name !== "x" && name !== "y") {
                this.report("error", "axis:" + String(name), "\"axis\" must be \"x\" or \"y\", but got " + JSON.stringify(name) + ". The scroll direction of the page (\"" + key_axis + "\") is used instead.");
                name = undefined;
            }
            if (name === undefined) name = key_axis;
            return name === "y"
                ? { pos: "top", size: "height", screen: window_height, cross: key_axis !== "y" }
                : { pos: "left", size: "width", screen: window_width, cross: key_axis === "y" };
        },



        /**
         * start・end の位置を、あと何px / 何px過ぎたかで返す（過ぎていればプラス）
         * @param {Element} view 基準の要素
         * @param {object} range { start, end, axis }。省略した方は、従来と同じ位置（start: "top top"、end: "bottom top"）
         */
        getGaps: function getGaps(view, range) {
            let rect = this.getRect(view),
                axis = this.getAxis(range),
                gap = function (point) {
                    let left = axis.screen * point.screen + point.screen_px - (rect[axis.pos] + rect[axis.size] * point.view + point.view_px);
                    // 流し終わった所でちょうど重なる時に、画面の座標の端数で「届いていない」とならないようにする
                    return axis.cross && Math.abs(left) < 0.1 ? 0 : left;
                };
            return {
                start: gap(this.parseRange("start", range.start)),
                end: gap(this.parseRange("end", range.end))
            };
        },



        /**
         * "top bottom" のような位置の指定を読み取る
         * 1つ目が view の中の位置、2つ目が画面の中の位置。その2つが重なった時を表す。2つ目を省略すると画面の先頭
         * top・left（先頭）、center（中央）、bottom・right（終わり）、"80%"、"100px" が使える
         */
        parseRange: function parseRange(name, value) {
            let fallback = name === "end" ? "bottom top" : "top top";
            if (value === undefined) value = fallback;

            let parsed = range_cache.get(value);
            if (parsed) return parsed;

            let words = { top: 0, left: 0, center: 0.5, bottom: 1, right: 1 },
                read = function (word) {
                    if (Object.prototype.hasOwnProperty.call(words, word)) return { ratio: words[word], px: 0 };
                    let m = /^(-?\d*\.?\d+)(%|px)$/.exec(word);
                    if (!m) return null;
                    return m[2] === "%" ? { ratio: +m[1] / 100, px: 0 } : { ratio: 0, px: +m[1] };
                },
                parts = typeof value === "string" ? value.trim().split(/\s+/) : [],
                a = read(parts[0]),
                b = parts.length > 1 ? read(parts[1]) : { ratio: 0, px: 0 };

            if (!a || !b || parts.length > 2) {
                this.report("error", "range:" + name + ":" + String(value), "\"" + name + "\" must be a position such as \"top bottom\" (the point on view, then the point on the screen), but got " + JSON.stringify(value) + ". Use top, center, bottom, left, right, a percentage (\"80%\") or pixels (\"100px\"). \"" + fallback + "\" is used instead.");
                return this.parseRange(name, fallback);
            }
            parsed = { view: a.ratio, view_px: a.px, screen: b.ratio, screen_px: b.px };
            if (range_cache.size >= 200) range_cache.clear();
            range_cache.set(value, parsed);
            return parsed;
        },



        /**
         * tween系で書き込む進捗率（0〜1）を返す。書き込まなくてよい時は null を返す
         * 終わりを過ぎた時は、1回だけ 1 を返して終わりの値を書き込ませる。その後は、ほかの演出が同じ要素を動かせるように書き込まない
         * （速くスクロールして終わりを飛び越えた時に、途中の値で止まらないようにするため）
         * @param {string} kind 演出の種類（同じ要素・同じ view で、違うプロパティを動かす時のため）
         */
        getStep: function getStep(el, view, kind, fraction) {
            if (isNaN(fraction)) return null; // view に大きさがない（display: none など）

            let views = tween_done.get(el);
            if (!views) {
                views = new WeakMap();
                tween_done.set(el, views);
            }
            let done = views.get(view);
            if (!done) {
                done = new Set();
                views.set(view, done);
            }

            if (fraction <= 1) {
                done.delete(kind);
                return Math.max(0, fraction);
            }
            if (done.has(kind)) return null;
            done.add(kind);
            return 1;
        },



        /**
         * "top: 10px; opacity: 0.5" のような宣言の文字列を、1つずつ style.setProperty で設定する
         * （cssText += で足すと、毎回スタイル全体を読み直すことになるため）
         */
        setStyleText: function setStyleText(el, txt) {
            // 「;」で区切る。ただし url(...) などのかっこの中の「;」では区切らない
            let decls = txt.split(/;(?![^(]*\))/);
            for (let i = 0; i < decls.length; i += 1) {
                let decl = decls[i],
                    colon = decl.indexOf(":");
                if (colon < 0) continue;

                let prop = decl.slice(0, colon).trim(),
                    value = decl.slice(colon + 1).trim(),
                    priority = "";
                if (!prop) continue;

                if (/!important$/i.test(value)) {
                    priority = "important";
                    value = value.replace(/\s*!important$/i, "");
                }
                el.style.setProperty(prop, value, priority);
            }
        },



        /**
         * tween系の from（tweenでは style）に含まれる数値の数と、to の数がそろっているか調べる
         * そろっていない時はコンソールにエラーを出して false を返す（同じ間違いは1回だけ出す）
         * @param {string} method エラーに出すメソッド名
         * @param {string} template from（または style）の文字列
         * @param {array} to 終了値の配列
         */
        checkTemplate: function checkTemplate(method, template, to) {
            let parsed = this.parseTemplate(template),
                from_name = method === "tween" ? "style" : "from", // tween() は style で渡す
                count = parsed.nums.length,
                to_count = Array.isArray(to) ? to.length : -1;
            if (count === to_count) return true;

            // スクロールのたびに呼ばれるので、同じ間違いのエラーは1回だけ出す
            // （from に getPos() の値を入れるなど、毎回違う文字列でも同じ間違いならまとめる）
            let key = "template:" + method + ":" + count + ":" + to_count + ":" + String(template).replace(/[\d.\-]+/g, "#"),
                detail = { [from_name]: template, to: to };
            if (to_count < 0) {
                Starstruck.prototype.report("error", key, method + "(): \"to\" must be an array of end values. This call is skipped until it is fixed.", detail);
            } else {
                Starstruck.prototype.report("error", key, method + "(): \"" + from_name + "\" contains " + count + " number(s), but \"to\" has " + to_count + " value(s). Make them the same length. " +
                    (to_count < count
                        ? "The text after the last number that has a value in \"to\" is dropped."
                        : "The extra values in \"to\" become NaN.") +
                    // 英字とくっついた数字（"translate3d(" の 3 など）があれば、エスケープのしかたも伝える
                    (to_count < count && /[a-z_]\d|(?:^|[^\\\d.])\d+[a-z_]*\(/i.test(String(template))
                        ? " Every digit is counted as a number, including one that is part of a name (such as the \"3\" in \"translate3d(\"). To keep it as text, put \"\\\" before it, e.g. \"translate\\3d(\" (\"translate\\\\3d(\" in a JS string literal)."
                        : ""), detail);
            }
            return false;
        },



        /**
         * 前回書き込んだ値と同じなら true を返す（同じ値を書き込み直さないために使う）
         * 値は要素ごと・用途（key）ごとに覚える
         */
        isSameAsLast: function isSameAsLast(el, key, value) {
            let last = last_written.get(el);
            if (!last) {
                last = {};
                last_written.set(el, last);
            }
            if (last[key] === value) return true;
            last[key] = value;
            return false;
        },



        tween: function tween(obj, speed, easing) {
            // 正規表現で数値部分を取得し計算した値で置換する
            /*
                star.tween({
                    el: element,
                    view: element,
                    style: "top: 0px;",// 文字列
                    to: [50]// styleの数値ブロック分の終了値を配列で渡す
                });
            */
            if (!this.requireElements("tween", obj, ["el", "view"])) return;
            speed = speed || 1; //引数を省略した際のデフォルトは1
            let ease = this.getEasing(easing), // 引数を省略した際はlinear（従来どおりの直線的な変化）
                fraction = this.getProgress(obj.view, obj); // 進捗率

            // style に含まれる数値の数と to の数が違う時はコンソールにエラーを出す（動きは従来どおり）
            if (!this.checkTemplate("tween", obj.style, obj.to) && !Array.isArray(obj.to)) return;

            let parsed = this.parseTemplate(obj.style),
                past = fraction > 1,
                step = this.getStep(obj.el, obj.view, "tween:" + parsed.shape, fraction);
            if (step === null) return;

            let txt = this.buildTemplate(parsed, obj.to, ease(step), speed, obj.roundOff),
                key = "tween:" + obj.style,
                same = this.isSameAsLast(obj.el, key, txt),
                last = last_written.get(obj.el);

            // ほかの区間の演出が終わりの値を書き込んだ後は、今いる区間の値を書き直す（同じ値でも、上書きされているため）
            if (past) last.finals = (last.finals || 0) + 1;
            let overwritten = step > 0 && last[key + "@"] !== last.finals;
            last[key + "@"] = last.finals;

            // 前回と同じ値なら書き込まない
            if (!same || overwritten) this.setStyleText(obj.el, txt);
        },



        tweenAttr: function tweenAttr(obj, speed, easing) {
            // 正規表現で数値部分を取得し計算した値で置換する
            /*
                star.tween({
                    el: element,
                    view: element,
                    attr: data-attr,// 属性名 svg属性などに有効
                    from: "top: 0px;",// 属性値に設定される文字列
                    to: [50]// fromの数値ブロック分の終了値を配列で渡す
                });
            */
            if (!this.requireElements("tweenAttr", obj, ["el", "view"])) return;
            speed = speed || 1; //引数を省略した際のデフォルトは1
            let ease = this.getEasing(easing), // 引数を省略した際はlinear（従来どおりの直線的な変化）
                fraction = this.getProgress(obj.view, obj); // 進捗率

            // from に含まれる数値の数と to の数が違う時はコンソールにエラーを出す（動きは従来どおり）
            if (!this.checkTemplate("tweenAttr", obj.from, obj.to) && !Array.isArray(obj.to)) return;

            let parsed = this.parseTemplate(obj.from),
                step = this.getStep(obj.el, obj.view, "attr:" + obj.attr + ":" + parsed.shape, fraction);
            if (step === null) return;

            let txt = this.buildTemplate(parsed, obj.to, ease(step), speed, obj.roundOff);
            // 今の属性値と同じなら書き込まない（属性はほかの処理で書き換えられることもあるので、実際の値と比べる）
            if (obj.el.getAttribute(obj.attr) !== txt) {
                obj.el.setAttribute(obj.attr, txt);
            }
        },



        scene: function (obj, speed) {
            if (!this.requireElements("scene", obj, ["el", "view"])) return;
            speed = speed || 1; //引数を省略した際のデフォルトは1 opacityのように0-1で変化させるものは1000などを渡すこと
            obj.unit = obj.unit || "";

            // view の先頭が画面の先頭を過ぎてから進んだ距離
            // cssText += で足すと毎回スタイル全体を読み直すので、プロパティ1つだけを設定する
            let value = -this.getRect(obj.view)[key_t_l] / speed;

            if (obj.end !== undefined && value >= obj.end) {
                value = obj.end;
            }
            obj.el.style.setProperty(obj.prop, value + obj.unit);
        },



        /**
         * view が画面を通り過ぎる間、el を画面の同じ位置に止めておく（position: sticky のような動き）
         * 初期設定の擬似スクロールでは sticky が効かないので、スクロールした分だけ el を逆に動かして止める。
         * star.pin({
         *     el: 止める要素（view の中に置く）,
         *     view: 止めておく区間の要素（el より長くする）,
         *     offset: 80 // 画面の先頭から何pxの位置で止めるか（省略時は 0）
         * });
         */
        pin: function pin(obj) {
            if (!this.requireElements("pin", obj, ["el", "view"])) return;

            let el_rect = this.getRect(obj.el),
                view_rect = this.getRect(obj.view),
                st = pinned.get(obj.el);
            if (!st) {
                st = { shift: 0, rect: null, natural: 0 };
                pinned.set(obj.el, st);
            }
            // 動かす前の位置。測った時に動かしていた分を引く（同じフレームで2回呼ばれた時は、計算し直さない）
            if (st.rect !== el_rect) {
                st.rect = el_rect;
                st.natural = el_rect[key_t_l] - st.shift;
            }

            let room = view_rect[key_t_l] + view_rect[key_size] - (st.natural + el_rect[key_size]), // view の終わりまでに動ける量
                shift = Math.max(0, Math.min(room, (+obj.offset || 0) - st.natural));
            shift = Math.round(shift * 100) / 100;
            if (shift === st.shift) return;

            st.shift = shift;
            let property = this.pinProperty();
            if (property === "translate") {
                obj.el.style.setProperty(property, key_axis !== "y" ? shift + "px" : "0px " + shift + "px");
            } else {
                obj.el.style.setProperty(property, key_translate + "(" + shift + "px)");
            }
        },

        /**
         * 縦に進むページの途中だけ、要素を横に流す（横スクロールのページでは、縦に流す）
         * 画面に止める・流す長さを測る・区間の高さを決める・大きさが変わったら測り直す、をまとめて行う。
         * 中の要素の演出は、その要素を view に渡して axis: "x" を付けると、横の位置で決まる。
         * star.flow({
         *     el: 横に流す要素（画面より長い、横並びの要素）,
         *     view: 区間の要素（高さはこの関数が決める）,
         *     stage: 画面に止める要素（省略時は el の親）,
         *     offset: 80, // 画面の先頭から何pxの位置で止めるか（省略時は 0）
         *     hold: 200 // 流し終わったあと、止めておく長さ（px。省略時は 0）
         * }, "easeInOutSine");
         */
        flow: function flow(obj, easing) {
            if (!this.requireElements("flow", obj, ["el", "view"])) return;
            let el = obj.el,
                view = obj.view,
                stage = obj.stage === undefined ? el.parentElement : obj.stage;
            if (obj.stage !== undefined && !this.requireElements("flow", obj, ["stage"])) return;
            if (stage === view || stage === el || !view.contains(stage) || !stage.contains(el)) {
                this.report("error", "flow:nest", "flow(): the elements must be nested as view > stage > el, for example <section id=\"view\"><div id=\"stage\"><div id=\"el\">...</div></div></section>. This call is skipped until it is fixed.", obj);
                return;
            }

            let st = flows.get(el),
                offset = +obj.offset || 0,
                hold = Math.max(0, +obj.hold || 0);
            if (!st) {
                st = { stage: stage, view: view, pos: 0, distance: 0, hold: hold, offset: offset, ease: null, dirty: true, original: view.style[key_size] };
                flows.set(el, st);
                this.watchFlow(el, st);
            }
            st.offset = offset;
            st.ease = this.getEasing(easing);
            if (st.hold !== hold) {
                st.hold = hold;
                st.dirty = true;
            }
            if (st.dirty) this.measureFlow(el, st);

            this.pin({ el: stage, view: view, offset: offset });

            // 区間の中で進んだ割合だけ流す
            let passed = offset - this.getRect(view)[key_t_l],
                fraction = st.distance > 0 ? Math.min(1, Math.max(0, passed / st.distance)) : 0,
                pos = -Math.round(st.distance * st.ease(fraction) * 100) / 100 || 0;
            if (pos === st.pos) return;

            let moved = pos - st.pos,
                property = this.pinProperty(),
                horizontal = key_axis === "y"; // 流す向き
            st.pos = pos;
            if (property === "translate") {
                el.style.setProperty(property, horizontal ? pos + "px" : "0px " + pos + "px");
            } else {
                el.style.setProperty(property, (horizontal ? "translateX(" : "translateY(") + pos + "px)");
            }

            // このフレームで先に測ってある中の要素の位置も、流した分だけずらす（測り直すと、レイアウトの計算が増えるため）
            if (frame_rects) {
                frame_rects.forEach(function (rect, known) {
                    if (!el.contains(known)) return;
                    frame_rects.set(known, {
                        left: rect.left + (horizontal ? moved : 0),
                        top: rect.top + (horizontal ? 0 : moved),
                        width: rect.width,
                        height: rect.height
                    });
                });
            }
        },

        // flow() で流す長さを測り、区間の高さ（止める要素の高さ + 流す長さ + 止めておく長さ）を決める
        measureFlow: function measureFlow(el, st) {
            this.fitContainer();
            let page = key_axis === "y" ? "Height" : "Width",
                cross = key_axis === "y" ? "Width" : "Height",
                stage_size = st.stage["offset" + page],
                css = window.getComputedStyle(st.view),
                edges = key_axis === "y" ? ["Top", "Bottom"] : ["Left", "Right"],
                extra = 0; // box-sizing: border-box の時に足す、余白と枠線

            st.dirty = false;
            st.distance = Math.max(0, el["scroll" + cross] - st.stage["client" + cross]);
            if (css.boxSizing === "border-box") {
                edges.forEach(function (edge) {
                    extra += (parseFloat(css["padding" + edge]) || 0) + (parseFloat(css["border" + edge + "Width"]) || 0);
                });
            }
            st.view.style[key_size] = stage_size + st.distance + st.hold + extra + "px";

            // 止める要素の大きさが区間に合わせて変わる作り（height: 100% など）だと、測るたびに伸び続けるので、元に戻して知らせる
            if (Math.abs(st.stage["offset" + page] - stage_size) > 1) {
                st.view.style[key_size] = st.original;
                st.distance = 0;
                this.report("error", "flow:stage-size", "flow(): the " + key_size + " of \"stage\" must not depend on \"view\". Give it its own " + key_size + ", such as " + key_size + ": 100v" + (key_axis === "y" ? "h" : "w") + ".", st.stage);
            }
            // 読み込みの途中は、画像などでこれから長くなることがあるので知らせない（読み込みが終わったら測り直す）
            else if (st.distance === 0 && st.stage["client" + cross] > 0 && document.readyState === "complete") {
                let size = cross.toLowerCase();
                this.report("warn", "flow:no-distance", "flow(): nothing to move, because \"el\" is not " + (size === "width" ? "wider" : "taller") + " than \"stage\". Give \"el\" a " + size + " larger than the screen, such as " + size + ": max-content, and make sure \"stage\" does not grow with it.", el);
            }
            if (frame_rects) this.beginMeasure(); // 区間の長さが変わったので、位置を測り直させる
        },

        // .starstruck に幅の指定がないと、position: fixed にした時に中身の幅まで広がり、flow() で流す長さが 0 になる。
        // 左右を画面に合わせて、画面の幅に収める。幅の指定がある時は、付けても幅が変わらないので元に戻す
        fitContainer: function fitContainer() {
            if (key_axis !== "y" || Starstruck.touch_mode !== true || container_base.indexOf("left") !== -1) return;
            let before = container.style.cssText,
                fit = "left: 0px; right: 0px; ",
                width;
            container.style.cssText = before + "; position: fixed;";
            width = container.offsetWidth;
            container.style.cssText += fit;
            if (container.offsetWidth === width) {
                container.style.cssText = before;
                return;
            }
            container_base += fit;
            Starstruck.sizeDirty = true; // 幅が変わると、文字の折り返しで高さも変わる
        },

        // flow() の要素を見張る。大きさが変わったら測り直し、中のリンクなどにフォーカスが移ったら見える所まで進む
        watchFlow: function watchFlow(el, st) {
            let remeasure = function () {
                flows.forEach(function (each) { each.dirty = true; });
                instance.wake();
            };
            if (window.ResizeObserver) {
                if (!flow_observer) flow_observer = new ResizeObserver(remeasure);
                flow_observer.observe(el);
                flow_observer.observe(st.stage);
            } else {
                this.addEvent(window, "resize", remeasure);
            }

            if (document.readyState !== "complete") this.addEvent(window, "load", remeasure);

            // フォーカスやページ内検索で、ブラウザが止める要素の中を直接スクロールすると、流す位置とずれるので戻す
            this.addEvent(st.stage, "scroll", function () {
                instance.resetFlowScroll(st);
            }, { passive: true });
            this.addEvent(el, "focusin", function (e) {
                if (paused || isSwipe || isBarDrag) return;
                try {
                    if (!e.target.matches(":focus-visible")) return; // マウスで押した時は動かさない
                } catch (err) { /* :focus-visible に未対応のブラウザでは常に動かす */ }
                instance.resetFlowScroll(st);
                let axis = instance.getAxis({ axis: key_axis === "y" ? "x" : "y" }),
                    rect = e.target.getBoundingClientRect(),
                    shown = rect[axis.pos] >= 0 && rect[axis.pos] + rect[axis.size] <= axis.screen,
                    view_rect = st.view.getBoundingClientRect(),
                    inside = view_rect[key_t_l] <= st.offset + 1 && st.offset - view_rect[key_t_l] <= st.distance + st.hold + 1;
                if (!shown || !inside) instance.scrollToPos(instance.getFlowGoal(e.target));
            });
        },

        resetFlowScroll: function resetFlowScroll(st) {
            if (st.stage.scrollLeft) st.stage.scrollLeft = 0;
            if (st.stage.scrollTop) st.stage.scrollTop = 0;
        },

        // 要素が flow() で流している中にあれば、その流す要素を返す
        findFlow: function findFlow(target) {
            let found = null;
            flows.forEach(function (st, el) {
                if (el !== target && el.contains(target)) found = el;
            });
            return found;
        },

        // flow() で流している中の要素が、画面の中央に来る時のスクロール位置（ページの先頭からのpx）。中にない時は null
        getFlowGoal: function getFlowGoal(target) {
            let el = this.findFlow(target);
            if (!el) return null;
            let st = flows.get(el);
            instance.resetFlowScroll(st);

            let axis = instance.getAxis({ axis: key_axis === "y" ? "x" : "y" }),
                rect = target.getBoundingClientRect(),
                stage_rect = st.stage.getBoundingClientRect(),
                away = rect[axis.pos] + rect[axis.size] / 2 - (stage_rect[axis.pos] + stage_rect[axis.size] / 2),
                wanted = st.distance > 0 ? Math.min(1, Math.max(0, (away - st.pos) / st.distance)) : 0, // 流し終わりまでの割合
                fraction = 0,
                now = Starstruck.touch_mode === true ? -Starstruck.scroll[key_axis] : instance.getPos()[key_axis];
            // イージングが付いている時は、その割合になる進み具合を探す
            while (fraction < 1 && st.ease(fraction) < wanted) fraction += 0.01;
            let low = Math.max(0, fraction - 0.01),
                high = Math.min(1, fraction);
            for (let i = 0; i < 12; i += 1) {
                let middle = (low + high) / 2;
                if (st.ease(middle) < wanted) low = middle; else high = middle;
            }
            return Math.round(now + st.view.getBoundingClientRect()[key_t_l] - st.offset + high * st.distance);
        },



        // pin() で使う CSS プロパティ。translate なら、使う人が transform を別に使える。対応していないブラウザでは transform を使う
        pinProperty: function pinProperty() {
            return "translate" in container.style ? "translate" : "transform";
        },



        /**
         * @param {object} obj 設定用のオブジェクト
         * @param {number} speed スピード
         * このように呼びだす
         * star.scrollpath({
         *     el: 移動させるオブジェクト,
         *     txtPath: 参照させるSVGのtxtPathオブジェクト,
         *     view: star.endPoint, // 参照するview
         *     from: '0%', // pathのどこから始めるか
         *      to: [100], // pathのどこで終了するか
         * }, 1, "easeInOutSine"); // 第3引数でイージングを指定できる（省略時はlinear）
         */
        scrollpath: function _scrollpath(obj, speed, easing) {
            if (!this.requireElements("scrollpath", obj, ["el", "txtPath", "view"])) return;
            // 文字の位置を測るので、txtPath は文字の入った textPath 要素でないといけない
            if (typeof obj.txtPath.getNumberOfChars !== "function" || obj.txtPath.getNumberOfChars() < 1) {
                this.report("error", "scrollpath:txtPath-empty", "scrollpath(): \"txtPath\" must be an SVG <textPath> element with at least one character in it. This call is skipped until it is fixed.", obj);
                return;
            }

            //引数を省略した際のデフォルトは1　opacityのように0-1で変化させるものは1000などを渡すこと
            speed = speed || 1;

            // obj.txtPathのstartOffsetのtween
            Starstruck.prototype.tweenAttr({
                el: obj.txtPath,
                view: obj.view,
                start: obj.start,
                end: obj.end,
                axis: obj.axis,
                attr: 'startOffset',
                from: obj.from,
                to: obj.to,
                roundOff: obj.roundOff ? true : false
            }, speed, easing)

            let char = obj.txtPath.getExtentOfChar(0),
                rotate = obj.txtPath.getRotationOfChar(0),
                start = obj.txtPath.getStartPositionOfChar(0),
                end = obj.txtPath.getEndPositionOfChar(0);

            // 上記のtweenAttrの更新後、obj.elのsetAttributeNSを更新（今の値と同じなら書き込まない）
            let attrs = {
                x: String(start.x), // ほぼ使わない
                y: String(start.y), // ほぼ使わない
                transform: `rotate(${rotate}, ${start.x}, ${start.y})`
            };
            for (let name in attrs) {
                if (obj.el.getAttribute(name) !== attrs[name]) obj.el.setAttributeNS(null, name, attrs[name]);
            }
        },



        /**
         * 連番画像を1枚ずつ表示して、動画のように見せる
         * star.playImg({
         *     el: 画像のリスト（NodeListなど。毎フレーム探し直さないよう、初期化の時に1回だけ取得したものを渡すのがおすすめ）,
         *     class: 'クラス名', // el の代わりにクラス名でも指定できる（古い書き方）
         *     view: 基準にする要素, // 省略時は画面内にある間ループ再生する
         *     loop: true, // viewの範囲内でループ再生する
         *     autoplay: true // viewの範囲内で最後のコマまで再生して止まる
         * })
         * loop・autoplayがない時は、viewの中でのスクロールの進み具合に合わせてコマを選ぶ。
         * 表示するコマが変わった時だけ、前のコマと新しいコマの2枚の visibility を書き換える。
         */
        playImg: function _playImg(obj) {
            if (!obj || typeof obj !== "object") {
                this.report("error", "playImg:obj", "playImg() expects an options object, but got " + String(obj) + ".");
                return;
            }
            // view は省略できる。渡されている時だけ要素か調べる
            if (obj.view !== undefined && !this.requireElements("playImg", obj, ["view"])) return;

            // 要素のリストを取得
            obj.el = obj.class ? document.getElementsByClassName(obj.class) : obj.el;
            let imgs = obj.el;
            if (!imgs || typeof imgs.length !== "number") {
                this.report("error", "playImg:el", "playImg(): \"el\" must be a list of images (such as a NodeList from querySelectorAll), or pass \"class\" instead. This call is skipped until it is fixed.", obj);
                return;
            }
            let imgs_len = imgs.length;
            if (!imgs_len) {
                // 画像があとから追加されることもあるので、エラーではなく警告にする
                this.report("warn", "playImg:empty:" + (obj.class || ""), "playImg(): no images were found" + (obj.class ? " with the class \"" + obj.class + "\"" : " in \"el\"") + ". Nothing is played until images are found.", obj);
                return;
            }

            // 画像の組ごとの状態（表示中のコマ、1コマに満たない経過時間）。1枚目の画像をキーにして覚えておく
            // 要素が作り直された時はキーも変わるので、最初からやり直しになる
            let first = imgs[0],
                st = play_img_state.get(first);
            if (!st) {
                st = { shown: -1, frame: 0 };
                play_img_state.set(first, st);
            }

            // 再生中のコマ（ループ・自動再生用）。利用者が書き換えられるよう、従来どおり data-current から読む
            let current = Number(first.dataset.current || 0);
            if (!(current >= 0 && current < imgs_len)) current = 0;

            // 経過時間の分だけコマを進める（基準のフレーム1回で1コマ）
            // 120Hzの画面で2倍速にならないよう、1コマに満たない端数は貯めておく
            let advance = function () {
                let acc = st.frame + Starstruck.frameScale,
                    steps = Math.floor(acc);
                st.frame = acc - steps;
                return steps;
            };

            // index のコマだけを表示する。変わっていなければ何もしない
            let show = function (index) {
                if (index === st.shown) return;
                if (st.shown < 0 || st.shown >= imgs_len) {
                    // 初めて（または画像の数が変わった時）は、一度すべて隠す
                    for (let i = 0; i < imgs_len; i += 1) {
                        if (i !== index) imgs[i].style.visibility = "hidden";
                    }
                } else {
                    imgs[st.shown].style.visibility = "hidden";
                }
                imgs[index].style.visibility = "visible";
                st.shown = index;
            };

            // 再生中のコマを進めて保存する（変わった時だけ書き込む）
            let saveCurrent = function (next) {
                if (next !== current) first.setAttribute("data-current", next);
            };

            // 画面内に少しでも入っているか（viewが未設定なら1枚目の画像で判定する）
            // 画面外の時は何もしない（再生も止まり、タイマーをアイドルにできる）
            // （start・end がある時は、画面の外で範囲が終わることもあるので、コマを選ぶだけの時は画面外でも続ける）
            let area = this.getRect(obj.view || first),
                viewport_size = key_axis !== "y" ? window_width : window_height,
                axis = this.getAxis(obj),
                ranged = !!obj.view && obj.loop !== true && obj.autoplay !== true && (axis.cross || obj.start !== undefined || obj.end !== undefined),
                visible = area[key_t_l] < viewport_size && area[key_t_l] + area[key_size] > 0;
            // axis で違う向きが指定された時は、その向きでも画面に入っている時だけ再生する
            if (axis.cross) visible = visible && area[axis.pos] < axis.screen && area[axis.pos] + area[axis.size] > 0;
            if (!ranged && !visible) {
                return;
            }

            // viewが未設定ならautoplayでループする
            if (!obj.view) {
                show(current);
                saveCurrent((current + advance()) % imgs_len);
                Starstruck.keepAlive = true; // 画面内にある間は再生を続ける
                return;
            }

            if (obj.loop !== true && obj.autoplay !== true) {
                // ループフラグとオート再生がなしの場合。viewの中での進捗率で表示するコマを割り出す
                // 上で測った位置（area）を使い、ここでは測り直さない
                let fraction = ranged
                        ? Math.min(1, Math.max(0, this.getProgress(obj.view, obj)))
                        : Math.abs(area[key_t_l] / area[key_size]), // 進捗率
                    index = Math.round(imgs_len * fraction);

                if (!isFinite(index)) {
                    index = 0;
                } else if (index >= imgs_len) {
                    index = imgs_len - 1;
                }
                show(index);
                return;
            }

            // viewが画面内に少しでも入っている時のみ再生する（画面外の時は上でreturn済み）
            show(current);

            if (obj.loop === true) {
                // viewの範囲内でループする
                saveCurrent((current + advance()) % imgs_len);
                Starstruck.keepAlive = true; // 再生を続けるため次のフレームも描く
            } else if (current < imgs_len - 1) {
                // 最終フレームで停止。最終フレームまでは次のフレームも描く
                saveCurrent(Math.min(imgs_len - 1, current + advance()));
                Starstruck.keepAlive = true;
            }
        },



        scrollTo: function _scrollTo(e) {
            e = e || window.event;
            // 新しいタブで開くなどの操作（Ctrl・Cmd・Shift・Alt を押しながらのクリック）は、ブラウザに任せる
            if (e.type === "click" && (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) return false;
            let self = this;
            let reg = new RegExp("(#{1})([\\w\\-\\_]*)"); // 先頭が#記号かつ、-と_を含んだ文字列を取得する正規表現
            // リンクの中の span などを押した時も、リンク自身の href を読む
            let link = e.currentTarget && e.currentTarget.getAttribute ? e.currentTarget : e.target;
            if (link && !link.hasAttribute("href") && link.closest) link = link.closest("[href]");
            let href = link ? link.getAttribute("href") : null;
            if (href === null) {
                Starstruck.prototype.report("error", "scrollTo:href", "scrollTo(): the clicked element has no \"href\". Use it on links such as <a href=\"#section1\">.", e.target);
                return false;
            }
            _scrollTo.link_target = href.replace(reg, "$2"); // #記号を削除
            let target_view;

            if (_scrollTo.link_target !== "") {
                // IDが存在するのでターゲットにする
                target_view = document.getElementById(_scrollTo.link_target);
                if (!target_view) {
                    Starstruck.prototype.report("error", "scrollTo:#" + _scrollTo.link_target, "scrollTo(): no element has the id \"" + _scrollTo.link_target + "\" (from href=\"" + href + "\"). The link does not scroll.", link);
                    return false;
                }
            } else {
                // href="#" などリンク先がIDでない場合、
                // #が削除されて空文字なのでbodyをターゲットにする
                target_view = body;
            }

            // flow() で横に流している中の要素へは、それが画面の中央に来る所まで進む
            let flow_goal = instance.getFlowGoal(target_view);
            if (flow_goal !== null) {
                if (e.type === "click") {
                    e.preventDefault();
                    instance.replaceHash(_scrollTo.link_target);
                }
                instance.scrollToPos(flow_goal);
                return;
            }

            // 標準スクロールモード（touchmode: false）では、ブラウザ本来のリンクの移動に任せる
            // 慣性を付けた時は、初期設定と同じ動きで移動する
            if (Starstruck.touch_mode !== true && !inertia) return;

            // ブラウザ本来のリンクの移動は止めて、URL の # だけを書き換える
            // （止めないと、リンクを押すたびに履歴が増えて popstate も起き、「戻る」を押しても画面が動かない）
            if (e.type === "click") {
                e.preventDefault();
                instance.replaceHash(_scrollTo.link_target);
            }

            if (inertia) {
                instance.scrollToPos(instance.getPos()[key_axis] + target_view.getBoundingClientRect()[key_t_l]);
                return;
            }

            // スクロール値を取得
            let scrollPos = Math.floor(Starstruck.prototype.getPos()[key_axis]);
            let pos = target_view.getBoundingClientRect()[key_t_l]; // スクロール先の座標
            let viewPos = Math.floor(pos - scrollPos); // ドキュメント座標

            // 移動中に別のリンクが押された時は、そのまま新しい行き先へ向かう
            Starstruck.isNavigation = true;
            Starstruck[navigation_view_docPos] = viewPos;
            Starstruck.prototype.wake(); // 移動を始めるためにタイマーを動かす
        },



        /**
         * 履歴を増やさずに、URL の #以降を書き換える（読み込み直した時に、同じ場所から始められるようにする）
         * history.state は、ルーター（React Router など）が使っているので、そのまま残す
         */
        replaceHash: function replaceHash(id) {
            try {
                history.replaceState(history.state, "", location.pathname + location.search + (id ? "#" + id : ""));
            } catch (err) { /* 書き換えられない環境（sandbox の iframe など）では、スクロールだけする */ }
        },



        scrollToOnloaded: function _scrollToOnloaded() {
            // URLのアンカー（#以降の部分）を取得
            let url_hash = location.hash.substring(1); // #以降だけ取得

            // URLにアンカーが存在する場合
            if (url_hash) {
                let target_view = document.getElementById(url_hash);
                if (!target_view) return; // 同じidの要素がない時は移動しない
                // スクロール値を取得
                let scrollPos = Math.floor(Starstruck.prototype.getPos()[key_axis]);
                let pos = target_view.getBoundingClientRect()[key_t_l]; // スクロール先の座標
                let viewPos = Math.floor(pos - scrollPos); // ドキュメント座標

                Starstruck.isNavigation = true;
                Starstruck[navigation_view_docPos] = viewPos;
                Starstruck.prototype.wake(); // 移動を始めるためにタイマーを動かす
            }
        },



        addLocalNav: function _addLocalNav(attr_class, events) {
            events = events || "click";
            if (!document.getElementsByClassName(attr_class).length) {
                Starstruck.prototype.report("warn", "addLocalNav:none:" + attr_class, "addLocalNav(): no links were found with the class \"" + attr_class + "\".");
            }
            let self = this,
                i = 0,
                reg = new RegExp("(#{1})([\\w\\-\\_]*)"), // 先頭が#記号かつ、-と_を含んだ文字列を取得する正規表現
                href = "",
                view = "";

            // 要素のリストを取得
            Starstruck.nav_local = document.getElementsByClassName(attr_class);
            Starstruck.nav_local_len = Starstruck.nav_local.length;
            Starstruck.nav_local_viewList = [];

            let fn = function (e) {
                Starstruck.prototype.scrollTo(e);
            };

            for (i, Starstruck.nav_local_len; i < Starstruck.nav_local_len; i++) {
                Starstruck.prototype.addEvent(Starstruck.nav_local[i], events, fn);

                href = Starstruck.nav_local[i].getAttribute("href") || "";
                view = href.replace(reg, "$2"); // #記号を削除

                if (view !== "") {
                    // IDが存在するのでターゲットにする
                    let target = document.getElementById(view);
                    if (!target) {
                        // リンク先がない時は、ここで1回だけ知らせて、現在地の表示（is-current）からは外す
                        Starstruck.prototype.report("error", "addLocalNav:#" + view, "addLocalNav(): no element has the id \"" + view + "\" (from href=\"" + href + "\"). This link does not scroll and never gets \"is-current\".", Starstruck.nav_local[i]);
                    }
                    Starstruck.nav_local_viewList.push(target);
                } else {
                    // href="#" などリンク先がIDでない場合、
                    // #が削除されて空文字なのでbodyをターゲットにする
                    Starstruck.nav_local_viewList.push(body);
                }
            }

            let toggleCurrent = function () {
                let i = 0;
                for (i, Starstruck.nav_local_len; i < Starstruck.nav_local_len; i++) {
                    if (!Starstruck.nav_local_viewList[i]) continue; // リンク先がないもの（上でエラーを出し済み）
                    Starstruck.prototype.attachClass({
                        el: Starstruck.nav_local[i],
                        view: Starstruck.nav_local_viewList[i],
                        value: "is-current",
                        reset: true
                    });
                }
            }
            Starstruck.prototype.addEvent(window, "scroll", toggleCurrent);

            Starstruck.prototype.timers.add(toggleCurrent);
        },



        rgbToHsl: function (r, g, b) {
            // RGBをHSLに変換
            // RGB色空間からHSL色空間へ変換する
            //  r(red)  : 赤色 0-255の値
            //  g(green): 緑色 0-255の値
            //  b(blue) : 青色 0-255の値
            let max = Math.max(r, g, b);
            let min = Math.min(r, g, b);
            let hsl = {
                h: 0,
                s: 0,
                l: (max + min) / 2 // L(明度)
            };

            if (max != min) {
                // H(色相)
                if (max == r) hsl.h = 60 * (g - b) / (max - min);
                if (max == g) hsl.h = 60 * (b - r) / (max - min) + 120;
                if (max == b) hsl.h = 60 * (r - g) / (max - min) + 240;

                // S(彩度)
                if (hsl.l <= 127) {
                    hsl.s = (max - min) / (max + min);
                } else {
                    hsl.s = (max - min) / (510 - max - min);
                }
            }

            if (hsl.h < 0) {
                hsl.h = hsl.h + 360;
            }

            hsl.h = Math.round(hsl.h);
            hsl.s = Math.round(hsl.s * 100);
            hsl.l = Math.round((hsl.l / 255) * 100);
            return hsl;
        },



        hslToRgb: function (h, s, l) {
            // HSLをRGBに変換
            // HSL色空間からRGB色空間へ変換する
            //  h(hue)       : 色相/色合い       0-360度の値
            //  s(saturation): 彩度/鮮やかさ     0-100%の値
            //  l(lightness) : 明度/明るさ       0-100%の値
            let max, min;
            let rgb = {
                r: 0,
                g: 0,
                b: 0
            };

            if (h == 360) {
                h = 0;
            }

            if (l <= 49) {
                max = 2.55 * (l + l * (s / 100));
                min = 2.55 * (l - l * (s / 100));
            } else {
                max = 2.55 * (l + (100 - l) * (s / 100));
                min = 2.55 * (l - (100 - l) * (s / 100));
            }

            if (h < 60) {
                rgb.r = max;
                rgb.g = min + (max - min) * (h / 60);
                rgb.b = min;
            } else if (h >= 60 && h < 120) {
                rgb.r = min + (max - min) * ((120 - h) / 60);
                rgb.g = max;
                rgb.b = min;
            } else if (h >= 120 && h < 180) {
                rgb.r = min;
                rgb.g = max;
                rgb.b = min + (max - min) * ((h - 120) / 60);
            } else if (h >= 180 && h < 240) {
                rgb.r = min;
                rgb.g = min + (max - min) * ((240 - h) / 60);
                rgb.b = max;
            } else if (h >= 240 && h < 300) {
                rgb.r = min + (max - min) * ((h - 240) / 60);
                rgb.g = min;
                rgb.b = max;
            } else if (h >= 300 && h < 360) {
                rgb.r = max;
                rgb.g = min;
                rgb.b = min + (max - min) * ((360 - h) / 60);
            }

            rgb.r = Math.round(rgb.r);
            rgb.g = Math.round(rgb.g);
            rgb.b = Math.round(rgb.b);
            return rgb;
        },



        toDcml: function (n) {
            // 10進数に変換
            let original = n;
            // 3桁か6桁の16進数でない時はエラーを出して false を返す（数字も含めて調べる）
            if (typeof n !== "string" || !/^#?([\da-f]{3}|[\da-f]{6})$/i.test(n.trim())) {
                Starstruck.prototype.report("error", "toDcml:" + String(original), "color " + JSON.stringify(original) + " is not a 3- or 6-digit hex color code such as \"#fff\" or \"#ffffff\". You can also pass an array such as [255, 255, 255].");
                return false;
            }
            // #を削除
            n = n.trim().replace(/\#/, "");

            if (n.length === 3) {
                // 6桁にする（以前は正規表現の \d が文字列の中で効いておらず、"#123" のような数字を含む色が6桁にならなかった）
                n = n.replace(/([\da-f])([\da-f])([\da-f])/i, "$1$1$2$2$3$3");
            }

            let color = {
                r: parseInt(n.substring(0, 2), 16),
                g: parseInt(n.substring(2, 4), 16),
                b: parseInt(n.substring(4, 6), 16)
            };

            // オブジェクト形式で返す
            return color;
        },



        toHex: function (r, g, b) {
            // 16進数に変換
            // toHex(255, 255, 255);引数を10進数で渡す

            let color = {
                r: ("0" + r.toString(16)).slice(-2), // 桁が足りない時に0埋めする
                g: ("0" + g.toString(16)).slice(-2),
                b: ("0" + b.toString(16)).slice(-2)
            };

            // 文字列化
            return "#" + color.r + color.g + color.b;
        },



        tweenColor: function (obj) {
            // スクロールに応じてカラーをアニメーションさせる
            /*
                star.tweenColor({
                    el: element,
                    view: element,
                    from: "#ffffff",// or 配列[255, 255, 255]
                    to: "#000000"
                });
            */
            if (!this.requireElements("tweenColor", obj, ["el", "view"])) return;

            let fraction = this.getProgress(obj.view, obj); // 進捗率
            if (isNaN(fraction)) return; // view に大きさがない

            function toDcml(val) {
                if (Object.prototype.toString.call(val) !== "[object Array]") {
                    // 10進数の配列でないので10進数に変換。同じカラーコードは毎フレーム渡されるので、変換結果を覚えておく
                    let key = "color:" + val,
                        cached = template_cache.get(key);
                    if (!cached) {
                        cached = Starstruck.prototype.toDcml(val);
                        template_cache.set(key, cached);
                    }
                    val = cached;
                } else {
                    val = {
                        r: val[0],
                        g: val[1],
                        b: val[2]
                    };
                }
                return val;
            }

            // 1つの要素の色を複数の view でつないでいる時は、今いる区間の分だけを書き込む
            // （区間の前後でも色を書き込むので、全部書くと、ほかの区間の色で上書きされるため）
            if (!this.isColorTurn(obj.el, obj, fraction)) return;

            // 区間の前では from、過ぎた後では to のまま止める。速くスクロールして区間を飛び越えても、途中の色で止まらない
            fraction = Math.min(1, Math.max(0, fraction));

            // 渡された設定は書き換えない（同じ設定を毎回渡せるように）
            let from = toDcml(obj.from),
                to = toDcml(obj.to);
            if (!from || !to) return; // 色として読めない（toDcml でエラーを出し済み）

            // 色に進捗率をかけて計算
            let color = {
                r: Math.round((to.r - from.r) * fraction + from.r),
                g: Math.round((to.g - from.g) * fraction + from.g),
                b: Math.round((to.b - from.b) * fraction + from.b)
            };

            let rgb = "rgb(" + color.r + "," + color.g + "," + color.b + ")";
            if (!this.isSameAsLast(obj.el, "tweenColor", rgb)) { // 前回と同じ色なら書き込まない
                obj.el.style.backgroundColor = rgb;
            }
        },



        /**
         * tweenColor で、この view の色を要素に書き込んでよいか調べる
         * 同じ要素に複数の view を使っている時は、始まっている区間のうち、いちばん後ろのものを選ぶ
         * （どれも始まっていない時は、いちばん前のもの）。呼ぶ順番には左右されない
         * @param {Element} el 色を変える要素
         * @param {object} section 区間 { view, start, end }
         * @param {number} fraction view の進捗率
         */
        isColorTurn: function isColorTurn(el, section, fraction) {
            let last = color_view.get(el); // 前回、色を書き込んだ区間
            if (last && last.view === section.view && last.start === section.start && last.end === section.end && last.axis === section.axis) return true;
            if (last && last.view.isConnected) {
                let distance = this.getGaps(last.view, last).start - this.getGaps(section.view, section).start, // プラスなら、前回の区間より後ろで始まる
                    last_started = this.getProgress(last.view, last) >= 0;

                if (fraction >= 0) {
                    if (last_started && distance < 0) return false; // もっと後ろの区間が始まっている
                } else if (last_started || distance > 0) {
                    return false; // まだ始まっていないので、始まっている区間か、もっと前の区間に任せる
                }
            }
            color_view.set(el, { view: section.view, start: section.start, end: section.end, axis: section.axis });
            return true;
        },


        /**
         * @param {string} containerSelector コンテンツ全体を覆うコンテナのセレクタ
         * @param {string} endPointSelector 終端として設定する要素のセレクタ
         * setEntPoint('.container', '.endPoint') このように任意のセレクタで設定できる
         */
        setEndPoint: function setEndPoint(containerSelector, endPointSelector) {
            let container_selector = containerSelector ? containerSelector : '.starstruck', // 引数が省略された場合はデフォルトを設定
                end_point_selector = endPointSelector ? endPointSelector : '.endPoint';

            // キャッシュ作成（見つからなかった時は覚えず、次に呼ばれた時に探し直す）
            if (!setEndPoint.container || !setEndPoint.endPoint) {
                setEndPoint.container = document.querySelector(container_selector);
                setEndPoint.endPoint = document.querySelector(end_point_selector);
            }

            if (!setEndPoint.container || !setEndPoint.endPoint) {
                let missing = !setEndPoint.container ? container_selector : end_point_selector;
                Starstruck.prototype.report("error", "setEndPoint:" + missing,
                    "setEndPoint(): no element matches \"" + missing + "\"." +
                    (!endPointSelector && missing === '.endPoint' ? " Put an empty <div class=\"endPoint\"></div> at the end of the content, or pass your own selector: setEndPoint(\".starstruck\", \"#yourEndPoint\")." : "") +
                    " star.endPoint stays null, so methods that use it as \"view\" are skipped.");
                return;
            }

            let container = setEndPoint.container,
                endPoint = setEndPoint.endPoint,
                horizontal = key_axis !== "y",
                // スクロールできる量（updateSize() の distance_max と同じ決め方）。
                // 画面の大きさは window から取る。<body> の大きさは、中身が position: fixed になると 0 になることがある
                distance = Math.max(0, horizontal
                    ? container.clientWidth - window.innerWidth
                    : container.clientHeight - window.innerHeight),
                // 中身が画面の先頭からずれて始まる分（<body> の標準の余白 8px など）。その分だけ戻して、画面の先頭にそろえる。
                // classic ではスクロールで top / left が変わり、標準スクロールではずれの分もスクロールするので、戻さない
                offset = Starstruck.touch_mode === true && Starstruck.classic !== true
                    ? (horizontal ? container.offsetLeft : container.offsetTop)
                    : 0;

            // コンテンツ全体の終端の設定：最初の画面の先頭から、スクロールできる量だけの長さにする
            // （最後までスクロールした時に、終わりがちょうど画面の先頭に来る）
            endPoint.style.cssText = "position: absolute; " + key_t_l + ": " + -offset + "px; " + key_size + ": " + distance + "px;";
            Starstruck.prototype.endPoint = endPoint;
        }
    };

    instance = Starstruck.prototype;
    return Starstruck.prototype;
};



/**
 * Starstruck() に渡されたオプションを調べる
 * おかしい値はコンソールに警告を出して取り除き（初期値が使われる）、取り除いた後のオプションを返す。元のオブジェクトは書き換えない。
 * @param {object} option 渡されたオプション
 * @return {object} 調べた後のオプション
 */
function checkOptions(option) {
    let checked = {},
        warn = function (message) {
            console.warn("Starstruck: " + message);
        },
        isNumber = function (value) {
            return typeof value === "number" && isFinite(value);
        },
        // 数値のオプションの決まり（範囲の説明は警告にそのまま出す）
        numbers = {
            spring: { ok: function (v) { return v > 0; }, range: "greater than 0", fallback: 1 },
            friction: { ok: function (v) { return v >= 0 && v < 1; }, range: "0 or more and less than 1 (1 or more never stops gliding)", fallback: 0.9 },
            speed: { ok: function (v) { return v > 0; }, range: "greater than 0", fallback: 50 },
            speedScrollTo: { ok: function (v) { return v > 0 && v <= 1; }, range: "greater than 0 and up to 1", fallback: 0.5 },
            tick: { ok: function (v) { return v > 0; }, range: "greater than 0 (milliseconds)", fallback: 16 }
        },
        booleans = ["touchmode", "inertia", "keyboard", "classic"],
        known = Object.keys(numbers).concat(booleans, ["axis"]);

    if (typeof option !== "object" || Array.isArray(option)) {
        warn("Starstruck() expects an options object, such as Starstruck({ friction: 0.9 }). The options were ignored.");
        return checked;
    }

    Object.keys(option).forEach(function (name) {
        let value = option[name];

        if (known.indexOf(name) < 0) {
            // 書き間違いの時は、近い名前を教える（大文字・小文字の違い、1〜2文字の違い）
            let guess = known.filter(function (k) {
                return k.toLowerCase() === name.toLowerCase() || distance(k.toLowerCase(), name.toLowerCase()) <= 2;
            })[0];
            warn("unknown option \"" + name + "\" was ignored." + (guess ? " Did you mean \"" + guess + "\"?" : "") + " Available options: " + known.join(", ") + ".");
            return;
        }

        if (value === undefined) return; // 省略と同じ扱い

        if (numbers[name]) {
            let rule = numbers[name];
            if (!isNumber(value) || !rule.ok(value)) {
                warn("option \"" + name + "\" must be " + rule.range + ", but got " + JSON.stringify(value) + ". The default (" + rule.fallback + ") is used instead.");
                return;
            }
        } else if (booleans.indexOf(name) >= 0) {
            if (typeof value !== "boolean") {
                warn("option \"" + name + "\" must be true or false, but got " + JSON.stringify(value) + ". The default is used instead.");
                return;
            }
        } else if (name === "axis") {
            if (value !== "x" && value !== "y") {
                warn("option \"axis\" must be \"x\" (horizontal) or \"y\" (vertical), but got " + JSON.stringify(value) + ". \"y\" is used instead.");
                return;
            }
        }

        checked[name] = value;
    });

    if (checked.inertia === true && checked.touchmode !== false) {
        warn("option \"inertia\" only works with \"touchmode: false\" (native scrolling), so it was ignored. The default mode already has inertia.");
    }

    return checked;
}



// 2つの文字列が何文字違うか（オプション名の書き間違いを見つけるため）
function distance(a, b) {
    let prev = [],
        i, j;
    for (j = 0; j <= b.length; j += 1) prev[j] = j;
    for (i = 1; i <= a.length; i += 1) {
        let cur = [i];
        for (j = 1; j <= b.length; j += 1) {
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        prev = cur;
    }
    return prev[b.length];
}
export default Starstruck;
