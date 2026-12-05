(() => {
  "use strict";

  const VIEWS = [
    { label: "全機", eye: [10.4, 8.75, 16.0], target: [0, 2.31, 0] },
    { label: "螺旋升降器", eye: [-9.8, 6.5, 11.85], target: [-2.4, 2.93, 0.55] },
    { label: "俯視軌道", eye: [2.4, 15.5, 7.4], target: [0, 2.4, 0] },
  ];

  function create(root, markerLayer, { onSelect, onContextLoss }) {
    const THREE = globalThis.THREE;
    const smallerScreen = matchMedia("(max-width: 760px)");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.setAttribute("role", "img");
    renderer.domElement.setAttribute("aria-label", "木製彈珠機，包含多層軌道、轉動齒輪和螺旋升降器");
    root.prepend(renderer.domElement);
    renderer.domElement.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      onContextLoss(true);
    });
    renderer.domElement.addEventListener("webglcontextrestored", () => {
      onContextLoss(false);
      dirty = true;
    });

    const scene = new THREE.Scene();
    const room = new THREE.RoomEnvironment();
    const generator = new THREE.PMREMGenerator(renderer);
    const reflections = generator.fromScene(room, 0.07);
    scene.environment = reflections.texture;
    scene.environmentIntensity = 0.6;
    room.dispose();
    generator.dispose();

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 90);
    camera.position.fromArray(VIEWS[0].eye);
    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.target.fromArray(VIEWS[0].target);
    controls.enableDamping = !reducedMotion.matches;
    controls.dampingFactor = 0.095;
    controls.enablePan = false;
    controls.minDistance = 7.5;
    controls.maxDistance = 43;
    controls.minPolarAngle = 0.16;
    controls.maxPolarAngle = Math.PI * 0.487;
    controls.rotateSpeed = 0.68;
    controls.zoomSpeed = 0.76;
    controls.update();

    scene.add(new THREE.HemisphereLight(0xfff9ed, 0x9c7353, 1.12));
    const main = new THREE.DirectionalLight(0xffeddb, 1.95);
    main.position.set(-4.7, 11.0, 6.4);
    main.castShadow = true;
    main.target.position.set(0, 1.1, 0);
    main.shadow.mapSize.setScalar(smallerScreen.matches ? 768 : 1536);
    main.shadow.camera.left = -9;
    main.shadow.camera.right = 9;
    main.shadow.camera.top = 8;
    main.shadow.camera.bottom = -8;
    main.shadow.camera.near = 0.4;
    main.shadow.camera.far = 29;
    main.shadow.normalBias = 0.022;
    main.shadow.bias = -0.0003;
    main.shadow.radius = 3.8;
    scene.add(main, main.target);

    const rim = new THREE.DirectionalLight(0xfff5e8, 1.08);
    rim.position.set(4, 7, -7);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0xe6efff, 0.5);
    fill.position.set(8, 4.0, 5.2);
    scene.add(fill);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(47, 47),
      new THREE.ShadowMaterial({ color: 0x806147, opacity: 0.22 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.377;
    floor.receiveShadow = true;
    scene.add(floor);
    const contact = document.createElement("canvas");
    contact.width = contact.height = 128;
    const contactContext = contact.getContext("2d");
    const contactGradient = contactContext.createRadialGradient(64, 64, 15, 64, 64, 64);
    contactGradient.addColorStop(0, "rgba(82, 46, 28, 0.32)");
    contactGradient.addColorStop(0.61, "rgba(82, 46, 28, 0.18)");
    contactGradient.addColorStop(1, "rgba(82, 46, 28, 0)");
    contactContext.fillStyle = contactGradient;
    contactContext.fillRect(0, 0, 128, 128);
    const contactMap = new THREE.CanvasTexture(contact);
    contactMap.colorSpace = THREE.SRGBColorSpace;
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(15.1, 11.45),
      new THREE.MeshBasicMaterial({ map: contactMap, transparent: true, depthWrite: false, toneMapped: false }),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = -0.375;
    contactShadow.renderOrder = 1;
    scene.add(contactShadow);

    const machine = globalThis.MarbleMachine.create({ THREE, scene });
    const slots = globalThis.MarbleCircuit.SLOTS;
    const markerButtons = slots.map(({ index, label }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "marker";
      button.textContent = String(index + 1);
      button.setAttribute("aria-label", `第 ${index + 1} 段 ${label}`);
      button.addEventListener("click", () => onSelect(index));
      markerLayer.append(button);
      return button;
    });

    let width = 1;
    let height = 1;
    let view = 0;
    let editing = false;
    let transition = null;
    let dirty = true;
    let lastRunning = false;
    const projected = new THREE.Vector3();
    const stretch = new THREE.Vector3();
    const pivot = new THREE.Vector3();

    controls.addEventListener("change", () => { dirty = true; });
    controls.addEventListener("start", () => { transition = null; });
    reducedMotion.addEventListener("change", () => { controls.enableDamping = !reducedMotion.matches; });

    function resize() {
      width = Math.max(1, root.clientWidth);
      height = Math.max(1, root.clientHeight);
      const aspect = width / height;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, smallerScreen.matches ? 1.45 : 1.75));
      renderer.setSize(width, height, false);
      camera.aspect = aspect;
      camera.zoom = Math.min(1, aspect / (smallerScreen.matches ? 1.19 : 1.12));
      const shift = editing && !smallerScreen.matches ? -width * 0.105 : 0;
      camera.setViewOffset(width, height, shift, height * (smallerScreen.matches ? 0.034 : 0.023), width, height);
      camera.updateProjectionMatrix();
      dirty = true;
    }

    function setRoute(route, isEditing, selection) {
      machine.setRoute(route, { editing: isEditing, selected: selection });
      route.sections.forEach(({ index, key }) => {
        markerButtons[index].dataset.empty = String(!key);
      });
      setSelection(selection);
      dirty = true;
    }

    function setEditing(value) {
      editing = value;
      markerLayer.hidden = !value;
      resize();
    }

    function setSelection(index) {
      machine.setSelection(index);
      for (const [buttonIndex, button] of markerButtons.entries()) {
        button.setAttribute("aria-pressed", String(index === buttonIndex));
      }
      dirty = true;
    }

    function switchView() {
      view = (view + 1) % VIEWS.length;
      const { label, eye, target } = VIEWS[view];
      const position = new THREE.Vector3().fromArray(eye);
      const focus = new THREE.Vector3().fromArray(target);
      if (reducedMotion.matches) {
        camera.position.copy(position);
        controls.target.copy(focus);
        controls.update();
        dirty = true;
      } else {
        transition = {
          position,
          focus,
          from: camera.position.clone(),
          fromFocus: controls.target.clone(),
          start: performance.now(),
        };
      }
      return label;
    }

    function animateView(time) {
      if (!transition) return;
      const t = Math.min(1, Math.max(0, (time - transition.start) / 560));
      const ease = t * t * (3 - 2 * t);
      camera.position.copy(stretch.lerpVectors(transition.from, transition.position, ease));
      controls.target.copy(pivot.lerpVectors(transition.fromFocus, transition.focus, ease));
      dirty = true;
      if (t === 1) transition = null;
    }

    function layoutMarkers() {
      for (const { index, anchor } of slots) {
        const button = markerButtons[index];
        projected.fromArray(anchor);
        projected.y += 0.48;
        projected.project(camera);
        const x = (projected.x + 1) * width / 2;
        const y = (1 - projected.y) * height / 2;
        button.hidden = projected.z < -1 || projected.z > 1 || x < 18 || x > width - 18 || y < 18 || y > height - 18;
        button.style.transform = `translate3d(${Math.round(x - 18)}px, ${Math.round(y - 18)}px, 0)`;
      }
    }

    function draw(balls, time, dt, running, motor) {
      animateView(time);
      controls.update();
      if (!dirty && !running && !lastRunning) return;
      machine.update(balls, time / 1000, dt, motor);
      renderer.render(scene, camera);
      if (editing) layoutMarkers();
      lastRunning = running;
      dirty = false;
    }

    const observer = new ResizeObserver(resize);
    observer.observe(root);
    resize();

    return {
      draw, setRoute, setEditing, setSelection, switchView,
      invalidate() { dirty = true; },
    };
  }

  globalThis.MarbleStage = { create };
})();
