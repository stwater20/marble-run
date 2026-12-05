# Three.js browser bundle

`three.js` contains [Three.js r187](https://github.com/mrdoob/three.js/releases/tag/r187) with OrbitControls, RoomEnvironment, and RoundedBoxGeometry. The MIT license is in `three.LICENSE.txt`. The bundle provides the global `THREE` and runs from a local file or a static host without a CDN or runtime build.

To regenerate it, use a temporary directory and install the pinned build dependencies.

```sh
npm install --no-save three@0.187.0 esbuild@0.28.2
```

Save this as `three-entry.js` in that directory.

```js
export * from 'three';
export { OrbitControls } from 'three/addons/controls/OrbitControls.js';
export { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
export { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
```

Run the bundler and copy the output and Three.js license into this directory.

```sh
./node_modules/.bin/esbuild three-entry.js --bundle --format=iife \
  --global-name=THREE --platform=browser --target=es2020 --minify \
  --legal-comments=inline --banner:js='/*! Three.js r187 and addons | MIT License | See three.LICENSE.txt */' \
  --outfile=three.js
cp node_modules/three/LICENSE three.LICENSE.txt
```
