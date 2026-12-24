# Starstruck

English | [日本語](README.ja.md)

A JavaScript library that combines smooth, inertial scrolling with scroll-linked animations.

- Inertial scrolling (wheel, touch, drag and keyboard), plus a horizontal scroll mode
- Change styles, attributes (such as SVG paths) and background colors as the user scrolls
- Move elements along an SVG path, and play image sequences like a flipbook
- A custom scrollbar you can drag, and in-page links
- Timers stop when nothing is moving, so an idle page does no work

It has no dependencies. The npm package name is `starstruck-scroll`.

**Demo:** https://merry-mistake.com/scroll/

## Contents

- [Installation](#installation)
- [HTML and CSS](#html-and-css)
  - [Scrollbar CSS](#scrollbar-css)
- [Usage](#usage)
- [Options](#options)
- [How progress is calculated](#how-progress-is-calculated)
- [Methods](#methods)
- [Easing](#easing)
- [Keyboard, focus and find in page](#keyboard-focus-and-find-in-page)
- [Error messages](#error-messages)
- [Development](#development)
- [Acknowledgements](#acknowledgements)
- [License](#license)

## Installation

### npm

```sh
npm install starstruck-scroll
```

```js
import Starstruck from 'starstruck-scroll'
```

TypeScript type definitions are included.

### `<script>` tag

Load `dist/starstruck.min.js` to use the library as `window.Starstruck`.

```html
<script src="https://unpkg.com/starstruck-scroll"></script>
```

## HTML and CSS

Wrap the content you want to scroll in an element with the class `starstruck`.

```html
<body>
	<div class="starstruck">
		<section id="section1">...</section>
		<section id="section2">...</section>
		<!-- Only needed to track progress through the whole content (see setEndPoint()) -->
		<div class="endPoint"></div>
	</div>
</body>
```

### Scrollbar CSS

The library adds a scrollbar at the end of `<body>`. Its default look is in `starstruck.css`. **The library does not load any CSS automatically**, so load the file yourself.

```js
import 'starstruck-scroll/starstruck.css'
```

```html
<link rel="stylesheet" href="https://unpkg.com/starstruck-scroll/dist/starstruck.css">
```

A thin bar appears at the right edge of the screen for vertical scrolling, or at the bottom edge for horizontal scrolling (`axis: 'x'`). Users can drag it.

Override these variables to change how it looks.

```css
:root {
	--starstruck-scrollbar-size: 6px; /* Thickness of the bar */
	--starstruck-scrollbar-offset: 2px; /* Gap between the bar and the edge of the screen */
	--starstruck-scrollbar-radius: 999px; /* Corner radius */
	--starstruck-scrollbar-color: rgba(128, 128, 128, 0.55); /* Color of the bar */
	--starstruck-scrollbar-color-active: rgba(128, 128, 128, 0.85); /* Color while hovered or dragged */
	--starstruck-scrollbar-z-index: 9999; /* Stacking order */
}
```

The selectors in `starstruck.css` are wrapped in `:where()`, so their specificity is 0. If the variables are not enough, style `.starstruck-scrollbar__container` and `.starstruck-scrollbar__bar` in your own CSS. Your rules win regardless of load order.

| Class | Applied to |
| --- | --- |
| `starstruck-scrollbar__container` | The scrollbar container |
| `starstruck-scrollbar__bar` | The bar |
| `is-horizontal` | The container and `<body>`, when scrolling horizontally |
| `is-dragging` | The bar, while it is being dragged |

The library sets the length of the bar and its scroll position in the `style` attribute (`position: fixed` and `transform`, or `top` / `left` with `classic: true`). Do not set these in your CSS.

## Usage

1. Load `starstruck.css` and call `Starstruck()` once per page.
2. Pass `init()` a function to run on every scroll update. Call `tween()` and the other animation methods inside it.
3. Call `destroy()` when leaving the page.

```js
import Starstruck from 'starstruck-scroll'
import 'starstruck-scroll/starstruck.css' // Scrollbar styles

const star = Starstruck({ friction: 0.9 })
star.setEndPoint() // Only needed to track progress through the whole content

const box = document.getElementById('box')
const section1 = document.getElementById('section1')

star.init(() => {
	// While section1 scrolls past, move box 300px to the right and fade it out
	star.tween({
		el: box,
		view: section1,
		style: 'left: 0px; opacity: 1;',
		to: [300, 0],
	}, 1, 'easeOutCubic')
})

// In-page links (<a class="js-nav" href="#section2">)
star.addLocalNav('js-nav')
```

### React

After `destroy()`, the next screen can call `Starstruck()` again without reloading the page.

```jsx
import { useLayoutEffect } from 'react'
import Starstruck from 'starstruck-scroll'

const Page = () => {
	// Use useLayoutEffect: with useEffect, a timer can fire after the elements are removed but before cleanup runs
	useLayoutEffect(() => {
		const star = Starstruck({ friction: 0.9 })
		star.init(() => {
			// Animations
		})
		return () => star.destroy()
	}, [])

	return <div className="starstruck">...</div>
}
```

If you call `Starstruck()` again without calling `destroy()`, the library cleans up the previous instance, creates a new one, and logs a warning to the console.

## Options

| Name | Default | Description |
| --- | --- | --- |
| `axis` | `'y'` | Scroll direction. Use `'x'` for horizontal scrolling. Vertical wheel movement and vertical swipes also move the page sideways: swipe up to go forward, down to go back. |
| `touchmode` | `true` | Set to `false` to use the browser's native scrolling instead of inertial scrolling. `position: sticky` / `fixed` and `window.scrollY` then work as usual, and no custom scrollbar is added. Do not set this to `false` with `axis: 'x'`. |
| `inertia` | `false` | Set to `true` together with `touchmode: false` to add inertia to native scrolling. See [Native scrolling with inertia](#native-scrolling-with-inertia). |
| `keyboard` | `true` | Set to `false` to turn off keyboard control only. |
| `classic` | `false` | Set to `true` to move the content with `top` / `left` instead of `transform`. Turned on automatically in browsers that do not support `transform`. |
| `friction` | `0.9` | How much of the momentum is kept. From `0` up to, but not including, `1`. `0` means no inertia; values closer to `1` glide for longer. |
| `spring` | `1` | Strength of the pull toward the target position. Must be greater than `0`. |
| `speed` | `50` | Maximum push added per wheel step, in px. Inertia carries the page further than this: with the defaults, one step moves it about 450px. For less movement, lower `speed` or `friction`. |
| `speedScrollTo` | `0.5` | Speed of in-page link scrolling. Greater than `0`, up to `1`. |
| `tick` | `16` | Reference frame length for motion calculations, in milliseconds. `friction` and `spring` are values per frame of this length. Motion runs at the same speed whatever the display's refresh rate (60Hz, 120Hz and so on). |

If you pass an out-of-range value or an unknown option name, the library logs a warning to the console and uses the default.

### Native scrolling with inertia

```js
const star = Starstruck({ touchmode: false, inertia: true })
```

The wheel glides as in the default mode, but the library moves the browser's real scroll position. `position: sticky` / `fixed`, `window.scrollY` and libraries that rely on them keep working.

| | Default | `touchmode: false` | `touchmode: false` + `inertia: true` |
| --- | --- | --- | --- |
| Wheel | Inertia | Browser | Inertia |
| Touch | Inertia from the library | Browser | Browser |
| Dragging the page with the mouse | Yes | No | No |
| In-page links and `scrollToPos()` | Inertia | Browser | Inertia |
| Keyboard | Handled by the library | Browser | Browser |
| Scrollbar | Added by the library | Browser | Browser |
| `position: sticky` / `fixed` inside the content | No | Yes | Yes |

- `friction`, `spring` and `speed` affect the wheel only. Touch uses the device's own inertia.
- When the OS setting to reduce motion is on, the wheel scrolls without inertia.
- While the user scrolls by touch, elements held by `pin()` can lag slightly. Use `position: sticky` in this mode.
- Do not combine it with CSS `scroll-snap-type` on the page.

## How progress is calculated

`tween()` and the other animation methods work out their progress (0 to 1) from the element you pass as `view`.

- **0** when the **start** of `view` reaches the top of the screen (the left edge for horizontal scrolling)
- **1** when the **end** of `view` reaches the top of the screen

Past 1, the animation holds its final value.

### Changing where progress starts and ends

Pass `start` and `end` to choose the positions where progress becomes 0 and 1. Each is written as "**a point on `view`, then a point on the screen**", and is reached when the two meet.

```js
// From the moment card enters the screen from below until its center reaches the center of the screen
star.tween({
	el: card,
	view: card,
	style: 'opacity: 0;',
	to: [1],
	start: 'top bottom',
	end: 'center center',
})
```

| Value | Meaning |
| --- | --- |
| `top` / `left` | The start |
| `center` | The center |
| `bottom` / `right` | The end |
| `80%` | A percentage of the length, measured from the start |
| `100px` | A distance from the start |

- The defaults are `start: 'top top'` and `end: 'bottom top'`. You can pass just one of them.
- If you omit the second point, it is the top of the screen (the left edge for horizontal scrolling).
- They work with `tween()`, `tweenAttr()`, `tweenColor()`, `scrollpath()`, `playImg()` (when choosing the frame from progress), `attachClass()` / `dettachClass()`, and `attachFn()` (`start` only).
- Progress is based on the position along the scroll direction of the page. Pass `axis: 'x'` or `axis: 'y'` to change that. Use it for elements that move sideways inside [`flow()`](#flowoptions-easing).
- If an animation changes the position of its own `view`, progress changes too. Use a parent element that does not move as `view`.

### The end of the page

The last element on a page never reaches 1, because scrolling ends before its end reaches the top of the screen. To run from 0 to 1 over the whole content, call `setEndPoint()` and pass `star.endPoint` as `view`.

## Methods

These are the methods of the object returned by `Starstruck()` (`star` in the examples below).

### Basics

| Method | Description |
| --- | --- |
| `init(handler)` | Registers the function to run on every scroll update, and starts the library. |
| `destroy()` | Cleans up: stops timers, removes event listeners and the scrollbar, and restores the styles of `<body>` and the container. |
| `setEndPoint(containerSelector?, endPointSelector?)` | Sets the element that marks the end of the whole content. Defaults to `('.starstruck', '.endPoint')`. The element is then available as `star.endPoint`. |
| `scrollToPos(px)` | Scrolls to a position measured from the top of the page (the left edge for horizontal scrolling). |
| `pause()` / `resume()` | Stops and restarts scrolling by the user (wheel, touch, drag, keys and scrollbar). See [Pausing](#pausing). |
| `isPaused()` | Returns `true` while paused with `pause()`. |
| `addLocalNav(className, events?)` | Makes links with the class `className` (`href="#id"`) scroll to the element with that id. A link has the class `is-current` while its target is at the top of the screen. The `#id` in the URL is updated without adding a browser history entry. `events` defaults to `'click'`. |
| `getPos()` | Returns the current scroll position as `{ x, y }`. With inertial scrolling, this is how far the content has been moved (negative when scrolled down or right). With `touchmode: false`, it is `pageXOffset` / `pageYOffset`. |
| `getViewPos(el)` | Returns the position of an element, on the same basis as `getPos()`. |
| `addEvent(target, type, fn, options?)` / `remEvent(target, type, fn)` | Adds or removes an event listener. Listeners added with `addEvent` are all removed by `destroy()`. |

### Animations

Call all of these inside the function you pass to `init()`.

#### `tween(options, speed?, easing?)`

Changes the numbers in a style according to progress.

```js
star.tween({
	el: box, // Element to change
	view: section1, // Element that progress is based on
	style: 'top: 0px; opacity: 1;', // Starting style
	to: [200, 0], // End value for each number in style
}, 1, 'easeInOutSine')
```

- Properties are written one by one, so styles not listed in `style` are kept.
- The calculated value is divided by `speed` (default `1`). A negative value reverses the direction.
- `roundOff: true` rounds the calculated values to integers.

#### `tweenAttr(options, speed?, easing?)`

Changes the numbers in an attribute value. It works with any attribute, including SVG paths.

```js
star.tweenAttr({
	el: path,
	view: section1,
	attr: 'd',
	from: 'M0, 0 L100, 0 100, 100',
	to: [0, 0, 100, 0, 100, 50],
})
```

- With `attr: 'style'`, the entire inline style is replaced. Use `tween()` if you want to keep other styles.

For both `tween()` and `tweenAttr()`, the **count of numbers** in `style` / `from` must match the **length** of `to`. If they differ, the library logs an error to the console.

##### Digits that are not values (escaping)

**Every** number in `style` / `from` is treated as a value, even one that is part of a name, such as the `3` in `translate3d(`. Put a `\` before any digit that should not be treated as a value. The `\` is not included in the output.

```js
star.tween({
	el: box,
	view: section1,
	style: String.raw`transform: translate\3d(0px, 0px, 0px);`, // The 3 stays as text
	to: [0, -200, 0],
})
```

- In an ordinary string literal, write the `\` twice (`'translate\\3d(0px, 0px, 0px)'`). With `String.raw`, one is enough.
- All digits and periods that directly follow the `\` become text (`\12` → `12`).
- To output a single `\`, write `\\`. If a `\` is followed by anything other than a digit, a period or `\`, it is output as is.
- Digits in color codes (`#1a2b3c`) are also treated as values. Use `tweenColor()` to change colors.

#### `tweenColor(options)`

Changes the background color. Pass colors as `'#fff'` / `'#ffffff'` or `[255, 255, 255]`.

```js
star.tweenColor({ el: section2, view: section2, from: '#ffffff', to: '#003366' })
```

- The color stays at `from` before `view` starts, and at `to` after it ends.
- You can call it any number of times on the same element with different `view` elements. Only the color for the current section is applied, so you can chain three or more colors.

```js
star.tweenColor({ el: sky, view: section1, from: '#141d4a', to: '#c7658a' }) // Night → dawn
star.tweenColor({ el: sky, view: section2, from: '#c7658a', to: '#5cabe2' }) // Dawn → midday
```

#### `scene(options, speed?)`

Takes the distance scrolled since the start of `view` passed the top of the screen, divides it by `speed`, and sets the result on a CSS property.

```js
star.scene({ el: box, view: section1, prop: 'top', unit: 'px', end: 300 }, 2)
```

Pass `end` to cap the value.

#### `pin(options)`

Keeps an element at the same place on the screen while `view` scrolls past, like `position: sticky`. Use it with inertial scrolling, where `sticky` and `fixed` do not work inside the content.

```html
<section id="story" style="height: 300vh">
	<div id="stage" style="height: 100vh">...</div>
</section>
```

```js
star.pin({ el: stage, view: story })
```

- Put `el` inside `view`, and make `view` longer than `el`. `el` stays in place for the difference in length.
- `offset` sets the distance from the top of the screen in px (default `0`), for example to leave room for a header.
- The library writes the CSS `translate` property of `el`, so you can still use `transform` on it. Browsers without `translate` use `transform` instead.
- With `touchmode: false`, `position: sticky` is smoother.

#### `flow(options, easing?)`

Turns one section of a vertical page sideways. It keeps `stage` on screen and moves `el`. It also measures the distance, sets the height of `view`, and measures again when the screen or the content changes size.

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
	// Keep the parent of track on screen, and move track sideways
	star.flow({ el: track, view: story })

	cards.forEach((card) => {
		star.tween({
			el: card.firstElementChild,
			view: card,
			axis: 'x', // Use the horizontal position of card
			style: 'transform: translateY(100px); opacity: 0;',
			to: [0, 1],
			start: 'left right', // The left edge of card meets the right edge of the screen
			end: 'center center', // The centers of card and the screen meet
		})
	})
})
```

| Option | Default | Description |
| --- | --- | --- |
| `el` | (required) | Element to move sideways: a row wider than the screen (such as `width: max-content`) |
| `view` | (required) | The section. **Its height is set by the library** |
| `stage` | The parent of `el` | Element to keep on screen while `el` moves. Give it its own height, such as `100vh` |
| `offset` | `0` | Distance from the top of the screen in px where `stage` stays |
| `hold` | `0` | How long to stay after `el` has finished moving, in px of scrolling |

- Put `stage` inside `view`, and `el` inside `stage`.
- On a vertical page, if `.starstruck` has no width of its own, the library fits it to the width of the screen, so that it does not grow with `el`.
- If `el` is not wider than `stage`, there is nothing to move, and the library logs a warning to the console.
- **Add `axis: 'x'` to animations of the elements inside.** Progress is then based on where each element actually is, sideways. Even with an easing on `flow()`, the animations inside stay in step.
- Call `flow()` before the animations of the elements inside.
- When focus moves to a link inside with the Tab key, or an in-page link (`addLocalNav()`) points to an element inside, the page scrolls to where that element is visible.
- The library writes the CSS `translate` property of `el` and `stage`. `destroy()` restores everything, including the height of `view`.
- On a horizontal page (`axis: 'x'`), `el` moves vertically. Add `axis: 'y'` to the animations inside.

#### `scrollpath(options, speed?, easing?)`

Moves an element along an SVG path and rotates it to follow the path's direction. The `<textPath>` used as the guide must contain at least one character (it can be transparent).

```js
star.scrollpath({
	el: airplane, // SVG element to move
	txtPath: document.getElementById('txtpath'), // <textPath> that follows the path
	view: star.endPoint,
	from: '0%',
	to: [100],
}, 1, 'easeInOutSine')
```

#### `playImg(options)`

Shows a sequence of images one at a time, like a video. The page is updated only when the visible frame changes.

```js
// We recommend querying the frames once, during setup
const frames = document.querySelectorAll('.frames img')

star.init(() => {
	star.playImg({ el: frames, view: section3 }) // Choose the frame from the scroll position
})
```

| Setting | Behavior |
| --- | --- |
| Neither `loop` nor `autoplay` | Chooses the frame from the progress through `view`. |
| `loop: true` | Plays in a loop while `view` is on screen. |
| `autoplay: true` | Plays to the last frame and stops, running only while `view` is on screen. |
| `view` omitted | Plays in a loop while the images are on screen. |

You can pass `class: 'className'` instead of `el`. Nothing plays while off screen.

#### `attachClass(options)` / `dettachClass(options)`

Adds a class to `el` when the start of `view` reaches the top of the screen (`dettachClass` removes it).

```js
star.attachClass({ el: header, view: section2, value: 'is-dark', reset: true })
```

With `reset: true`, the change is undone once `view` has scrolled past.

To add a class when an element comes into view, use `start`.

```js
star.attachClass({ el: card, view: card, value: 'is-visible', start: 'top 80%' })
```

#### `attachFn(options)`

Calls a function once, when the start of `view` reaches the top of the screen.

```js
star.attachFn({ view: section3, fn: () => console.log('section3') })
```

Each combination of `view` and function runs only once. Even if you write `() => ...` inline in the function passed to `init()`, it is not called a second time. It can run again after you create a new instance with `Starstruck()`.

### Pausing

Stop the page behind a modal while it is open.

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

- If the page is moving, it stops where it is.
- Elements that scroll by themselves inside the modal still work.
- `scrollToPos()` and in-page links still move the page while it is paused.
- Image sequences that are playing keep playing.
- With `touchmode: false`, the library sets `overflow: hidden` on `<html>` and restores it on `resume()`.

### Other

| Method / property | Description |
| --- | --- |
| `easing` | The collection of easing functions. |
| `rgbToHsl(r, g, b)` / `hslToRgb(h, s, l)` | Convert between RGB (0–255) and HSL (0–360, 0–100, 0–100). |
| `toHex(r, g, b)` / `toDcml(hex)` | Convert between RGB and color codes (`'#ffffff'`). |

## Easing

Pass an easing as the third argument of `tween()`, `tweenAttr()` or `scrollpath()`. The default is `linear`.

```js
// By name
star.tween({ el, view, style: 'top: 0px;', to: [50] }, 1, 'easeOutCubic')

// Or as a function that takes progress t (0 to 1) and returns a value from 0 to 1
star.tweenAttr({ el, view, attr: 'x', from: '0', to: [100] }, 1, (t) => t * t)
```

| Curve | In (speeds up) | Out (slows down) | InOut (slow → fast → slow) |
| --- | --- | --- | --- |
| Quadratic | `easeInQuad` | `easeOutQuad` | `easeInOutQuad` |
| Cubic | `easeInCubic` | `easeOutCubic` | `easeInOutCubic` |
| Quartic | `easeInQuart` | `easeOutQuart` | `easeInOutQuart` |
| Quintic | `easeInQuint` | `easeOutQuint` | `easeInOutQuint` |
| Sine | `easeInSine` | `easeOutSine` | `easeInOutSine` |
| Exponential (Expo) | `easeInExpo` | `easeOutExpo` | `easeInOutExpo` |
| Circular (Circ) | `easeInCirc` | `easeOutCirc` | `easeInOutCirc` |
| Bouncing ball (Bounce) | `easeInBounce` | `easeOutBounce` | `easeInOutBounce` |

Bounce moves like a ball that drops to the floor, bounces three times and comes to rest. Out bounces at the end and In bounces at the start (the value goes up and down between 0 and 1).

## Keyboard, focus and find in page

These also work with inertial scrolling.

| Action | Result |
| --- | --- |
| ↑ / ↓ (also ← / → when scrolling horizontally) | Scrolls 40px at a time |
| PageUp / PageDown, Shift+Space / Space | Scrolls 90% of the screen at a time |
| Home / End | Goes to the start / end |
| Focus moves to an off-screen link or other element with Tab | Scrolls until the element is visible |
| Off-screen text is selected, for example by find in page | Scrolls until the text is visible |

- Over an element that scrolls by itself (a code block, a long menu and so on), the wheel and touch scroll that element, and the page moves once it reaches its end. To keep the page still even then, for example in a modal, set `overscroll-behavior: contain` on the element.
- In input fields (input / textarea / select / contenteditable), keys keep their normal behavior. Space also still activates a focused button or link.
- When the OS setting to reduce motion (`prefers-reduced-motion`) is on, in-page links and keyboard scrolling jump straight to the target without animation.
- Find in page can only be followed when the browser selects the text it finds (Firefox does this on every search, Chrome when the find bar is closed).

## Error messages

Usage mistakes are reported in the console with messages that start with `Starstruck:`. Each message is logged only once, even if it comes from code that runs on every scroll update.

- If an element is missing (for example, `view` or `el` is `null`), only that call is skipped. Scrolling and other animations keep working.
- An error thrown inside the function passed to `init()` does not stop scrolling.
- The one exception is a missing `starstruck` element. The library cannot do anything without it, so `Starstruck()` throws.

## Development

```sh
npm install
npm run build
```

`npm test` builds the library and runs the automated tests in the Chrome (or Edge) installed on your computer. To use another Chromium-based browser, set its path in the `BROWSER_PATH` environment variable.

`npm run build` creates the following files in `dist`.

| File | Purpose |
| --- | --- |
| `starstruck.esm.js` | For use with `import` |
| `starstruck.min.js` | For use with a `<script>` tag (`window.Starstruck`) |
| `starstruck.d.ts` | TypeScript types |
| `starstruck.css` | Default scrollbar styles (loaded by the user of the library) |

The source is `src/starstruck.js` and the types are in `src/starstruck.d.ts`. The output targets browsers that support ES2017.

## Acknowledgements

The set of easings and their names (Quad / Cubic / Sine / Expo / Circ / Bounce and so on, and the In / Out / InOut split) are based on the ideas in "Robert Penner's Easing Equations". The implementation was written independently from the mathematical formula of each curve (for Bounce, the parabolas of a ball bouncing off the floor). No original code was used or copied.

- Robert Penner's Easing Functions: http://robertpenner.com/easing/

## License

Released under the MIT License. See [LICENSE](LICENSE) for details.
