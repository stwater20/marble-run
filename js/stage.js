(() => {
  "use strict";

  const VIEWS = [
    { label: "全機", eye: [10.4, 8.75, 16.0], target: [0, 2.31, 0] },
    { label: "俯視軌道", eye: [0, 21.5, 3.2], target: [0, 1.9, 0] },
    { label: "螺旋升降器", eye: [-9.8, 6.5, 11.85], target: [-2.4, 2.93, 0.55] },
  ];

  function create(root, markerLayer, {
    onSelect = () => {},
    onTransformStart = () => {},
    onTransform = () => {},
    onTransformEnd = () => {},
    onContextLoss = () => {},
  } = {}, {
    interactive = true,
    showcase = false,
    framing = 1,
  } = {}) {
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
    const canvas = renderer.domElement;
    if (interactive) {
      canvas.setAttribute("aria-label", showcase ? "木製彈珠機，左右拖曳可旋轉。" : "3D 軌道工作區。拖曳空白處旋轉視角，或使用右鍵平移。");
    } else {
      canvas.setAttribute("aria-hidden", "true");
      canvas.style.pointerEvents = "none";
    }
    root.prepend(canvas);
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      finishDrag(true);
      onContextLoss(true);
    });
    canvas.addEventListener("webglcontextrestored", () => {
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

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 150);
    camera.position.fromArray(VIEWS[0].eye);
    const controls = new THREE.OrbitControls(camera, canvas);
    controls.target.fromArray(VIEWS[0].target);
    controls.enableDamping = !reducedMotion.matches;
    controls.dampingFactor = 0.095;
    controls.enablePan = false;
    controls.minDistance = 7.5;
    controls.maxDistance = 92;
    controls.minPolarAngle = 0.16;
    controls.maxPolarAngle = Math.PI * 0.487;
    controls.rotateSpeed = 0.68;
    controls.zoomSpeed = 0.76;
    controls.panSpeed = 0.78;
    controls.enabled = interactive;
    if (showcase) {
      controls.enableZoom = false;
      controls.minPolarAngle = 0.92;
      controls.maxPolarAngle = 1.42;
      canvas.style.touchAction = "pan-y";
    }
    controls.update();

    const ambient = new THREE.HemisphereLight(0xfff4e2, 0x9c7353, 1.1);
    scene.add(ambient);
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

    const rim = new THREE.DirectionalLight(0xe6dccb, 1.1);
    rim.position.set(4, 7, -7);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0xffd7b8, 0.55);
    fill.position.set(8, 4.0, 5.2);
    scene.add(fill);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.ShadowMaterial({ color: 0x3a2614, opacity: 0.2 }),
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
    const villages = new Map();
    function lightFor(place) {
      if (showcase && !assemblyEditing && !villages.has(place)) {
        const village = globalThis.MarbleVillage.build(THREE, place);
        villages.set(place, village);
        scene.add(village);
      }
      for (const [name, group] of villages) group.visible = !assemblyEditing && name === place;
      const night = place === "night";
      const day = place === "grove";
      scene.environmentIntensity = night ? 0.28 : 0.38;
      renderer.toneMappingExposure = night ? 0.87 : 0.91;
      ambient.intensity = night ? 0.36 : 0.65;
      main.color.set(day ? 0xffefca : 0xffcd91);
      main.intensity = night ? 2.55 : 2.25;
      main.position.set(-6, 9, 3);
      rim.color.set(night ? 0x96c6ff : day ? 0xfff8ca : 0xff9a64);
      rim.position.set(4, 3, -7);
      rim.intensity = night ? 2.6 : 2.2;
      fill.intensity = 0.38;
      floor.material.opacity = 0.52;
      floor.material.color.set(0x130604);
      contactShadow.material.opacity = 1;
      dirty = true;
    }
    if (markerLayer) markerLayer.hidden = true;
    const grid = new THREE.GridHelper(42, 42, 0xb59a78, 0xd8c8b0);
    grid.position.y = -0.364;
    grid.material.transparent = true;
    grid.material.opacity = 0.55;
    grid.material.depthWrite = false;
    grid.visible = false;
    scene.add(grid);

    const connectors = new THREE.Group();
    const connectorStyle = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const sockets = {
      in: new THREE.InstancedMesh(
        new THREE.TorusGeometry(0.12, 0.024, 6, 18), connectorStyle(0x4f7f7a), 128,
      ),
      out: new THREE.InstancedMesh(
        new THREE.OctahedronGeometry(0.102), connectorStyle(0xc8783a), 128,
      ),
      linked: new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.064, 10, 8), connectorStyle(0x5f7a4a), 128,
      ),
    };
    for (const mesh of Object.values(sockets)) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      connectors.add(mesh);
    }
    connectors.visible = false;
    scene.add(connectors);

    const guides = new THREE.Group();
    const moveAxes = new THREE.Group();
    const heightAxis = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 1.25, 0xc8783a, 0.23, 0.16);
    for (const [direction, color] of [
      [[1, 0, 0], 0xb2402e], [[0, 0, 1], 0x3f5a78],
    ]) {
      const axis = new THREE.Vector3(...direction);
      const base = axis.clone().multiplyScalar(-0.73);
      moveAxes.add(new THREE.ArrowHelper(axis, base, 1.46, color, 0.19, 0.12));
    }
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.8, 0.033, 8, 46),
      new THREE.MeshBasicMaterial({ color: 0x5f7a4a, toneMapped: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    const pivotLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]),
      new THREE.LineDashedMaterial({ color: 0x8a7a68, dashSize: 0.12, gapSize: 0.1, transparent: true, opacity: 0.63 }),
    );
    pivotLine.computeLineDistances();
    guides.add(moveAxes, heightAxis, ring, pivotLine);
    guides.visible = false;
    scene.add(guides);

    let width = 1;
    let height = 1;
    let view = 0;
    let editing = false;
    let assemblyEditing = false;
    let selected = null;
    let tool = "move";
    let gesture = null;
    let analysis = null;
    let currentPieces = new Map();
    let transition = null;
    let dirty = true;
    let lastRunning = false;
    const stretch = new THREE.Vector3();
    const pivot = new THREE.Vector3();
    const pointer = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();
    const workspace = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const front = new THREE.Vector3(0, 0, 1);
    const socketDirection = new THREE.Vector3();
    const instance = new THREE.Object3D();
    const raycaster = new THREE.Raycaster();
    raycaster.params.Line.threshold = 0.24;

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
      camera.zoom = showcase ? Math.min(1.02, aspect * (smallerScreen.matches ? 0.88 : 0.85)) : Math.min(1, aspect / (smallerScreen.matches ? 1.22 : 1.16)) * framing;
      camera.updateProjectionMatrix();
      dirty = true;
    }

    function setEditing(value) {
      if (editing === value) return;
      editing = value;
      if (!value) finishDrag(true);
      controls.enablePan = value;
      grid.visible = value;
      connectors.visible = value;
      canvas.dataset.editing = String(value);
    }

    function updateConnectors() {
      if (!editing || !analysis) return;
      for (const mesh of Object.values(sockets)) mesh.count = 0;
      for (const socket of analysis.ports) {
        if (socket.linked && socket.kind === "in") continue;
        const mesh = sockets[socket.linked ? "linked" : socket.kind];
        if (!mesh || mesh.count >= mesh.instanceMatrix.count) continue;
        instance.position.fromArray(socket.point);
        instance.scale.setScalar(socket.pieceId === selected ? 1.3 : 1);
        socketDirection.fromArray(socket.direction).normalize();
        if (!socketDirection.lengthSq()) socketDirection.copy(front);
        instance.quaternion.setFromUnitVectors(front, socketDirection);
        instance.updateMatrix();
        mesh.setMatrixAt(mesh.count, instance.matrix);
        mesh.count += 1;
      }
      for (const mesh of Object.values(sockets)) mesh.instanceMatrix.needsUpdate = true;
    }

    function updateGuides() {
      const piece = editing ? currentPieces.get(selected) : null;
      guides.visible = Boolean(piece);
      if (!piece) return;
      const section = analysis.sections.find(({ id }) => id === selected);
      if (tool === "rotate" || !section?.anchor) workspace.set(piece.x, piece.y, piece.z);
      else workspace.fromArray(section.anchor);
      workspace.y += 0.16;
      guides.position.copy(workspace);
      guides.updateMatrixWorld(true);
      const bottom = Math.abs(workspace.x) < 5.6 && Math.abs(workspace.z) < 3.82 ? 0.302 : -0.358;
      moveAxes.visible = tool === "move";
      ring.visible = tool === "rotate";
      heightAxis.visible = tool === "height";
      pivotLine.scale.y = Math.max(0.02, workspace.y - bottom);
      pivotLine.visible = workspace.y > bottom;
    }

    function setAssembly(pieces, model, { selected: selection = null, editing: enableEdits = true } = {}) {
      assemblyEditing = true;
      currentPieces = new Map(pieces.map((piece) => [piece.id, piece]));
      analysis = model;
      setEditing(enableEdits);
      selected = currentPieces.has(selection) ? selection : null;
      machine.setAssembly(pieces, model.sections, editing ? selected : null);
      updateConnectors();
      updateGuides();
      dirty = true;
    }

    function setIdleRoute(route) {
      assemblyEditing = false;
      setEditing(false);
      selected = null;
      analysis = null;
      currentPieces.clear();
      guides.visible = false;
      machine.setRoute(route);
      dirty = true;
    }

    function setSelection(id) {
      selected = currentPieces.has(id) ? id : null;
      if (assemblyEditing) machine.setAssemblySelection(editing ? selected : null);
      updateConnectors();
      updateGuides();
      dirty = true;
    }

    function setTool(current) {
      if (!["move", "rotate", "height"].includes(current)) return;
      tool = current;
      canvas.dataset.tool = tool;
      updateGuides();
      dirty = true;
    }

    function machineBounds() {
      const bounds = new THREE.Box3(new THREE.Vector3(-5.7, 0, -4), new THREE.Vector3(5.7, 6.3, 4));
      const sample = new THREE.Vector3();
      for (const section of analysis.sections) {
        for (const point of section.points) bounds.expandByPoint(sample.fromArray(point));
      }
      const size = bounds.getSize(new THREE.Vector3());
      const margin = Math.max(1, size.x / 11.4, size.y / 6.3, size.z / 8);
      return { bounds, margin };
    }

    function switchView() {
      view = (view + 1) % VIEWS.length;
      const { label, eye, target } = VIEWS[view];
      const position = new THREE.Vector3().fromArray(eye);
      const focus = new THREE.Vector3().fromArray(target);
      if (analysis?.sections.length && view !== 2) {
        const { bounds, margin } = machineBounds();
        if (margin > 1.1) {
          const direction = position.sub(focus).multiplyScalar(Math.min(margin, 3.35));
          bounds.getCenter(focus);
          position.copy(direction).add(focus);
        }
      }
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

    function setPointer(event) {
      const rect = canvas.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
      camera.updateMatrixWorld();
      raycaster.setFromCamera(pointer, camera);
    }

    function startDrag(event) {
      if (!editing || event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey) return;
      if (gesture || event.isPrimary === false) {
        if (gesture && event.pointerType === "touch") finishDrag(true);
        return;
      }
      setPointer(event);
      const hit = raycaster.intersectObjects(machine.getAssemblyPickables(), false)[0];
      const handle = tool === "move" ? moveAxes : tool === "height" ? heightAxis : ring;
      const guideHit = guides.visible ? raycaster.intersectObject(handle, true)[0] : null;
      if (!hit && !guideHit) return;
      const useGuide = guideHit && (!hit || guideHit.distance + 0.06 < hit.distance);
      const id = useGuide ? selected : hit.object.userData.pieceId;
      const piece = currentPieces.get(id);
      if (!piece) return;

      transition = null;
      onSelect(id);
      const point = (useGuide ? guideHit : hit).point;
      const plane = new THREE.Plane(up, -point.y);
      const start = new THREE.Vector3();
      raycaster.ray.intersectPlane(plane, start);
      const viewDepth = camera.position.distanceTo(point);
      const worldPerPixel = 2 * viewDepth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / (height * camera.zoom);
      gesture = {
        id, pointerId: event.pointerId, piece: { ...piece }, x: event.clientX, y: event.clientY,
        start, plane, worldPerPixel, tool, started: false,
      };
      controls.enabled = false;
      canvas.setPointerCapture(event.pointerId);
      event.stopImmediatePropagation();
      event.preventDefault();
    }

    function moveDrag(event) {
      if (!gesture || gesture.pointerId !== event.pointerId) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      const { id, piece, x, y, start, plane, worldPerPixel, tool: mode } = gesture;
      const dx = event.clientX - x;
      const dy = event.clientY - y;
      if (!gesture.started) {
        if (Math.hypot(dx, dy) < 4) return;
        gesture.started = true;
        canvas.dataset.dragging = "true";
        onTransformStart(id);
      }
      if (mode === "height") {
        onTransform(id, { y: piece.y - dy * worldPerPixel * 1.35 });
      } else if (mode === "rotate") {
        onTransform(id, { yaw: piece.yaw - dx * 0.014 });
      } else {
        setPointer(event);
        if (raycaster.ray.intersectPlane(plane, hitPoint)) {
          const moveX = hitPoint.x - start.x;
          const moveZ = hitPoint.z - start.z;
          const distance = Math.hypot(moveX, moveZ);
          // A nearly edge-on work plane can project a small screen drag very far.
          const maxTravel = Math.hypot(dx, dy) * worldPerPixel * 2.5;
          const scale = distance > maxTravel ? maxTravel / distance : 1;
          onTransform(id, { x: piece.x + moveX * scale, z: piece.z + moveZ * scale });
        }
      }
    }

    function finishDrag(cancelled) {
      if (!gesture) return;
      const { id, pointerId, started } = gesture;
      gesture = null;
      controls.enabled = true;
      delete canvas.dataset.dragging;
      if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
      if (started) onTransformEnd(id, cancelled);
      dirty = true;
    }

    function endPointer(event) {
      if (!gesture || gesture.pointerId !== event.pointerId) return;
      event.stopImmediatePropagation();
      finishDrag(event.type !== "pointerup");
    }

    function draw(balls, time, dt, running, motor) {
      animateView(time);
      controls.update();
      if (!dirty && !running && !lastRunning) return;
      machine.update(balls, time / 1000, dt, motor);
      renderer.render(scene, camera);
      lastRunning = running;
      dirty = false;
    }

    canvas.addEventListener("pointerdown", startDrag, true);
    canvas.addEventListener("pointermove", moveDrag, true);
    canvas.addEventListener("pointerup", endPointer, true);
    canvas.addEventListener("pointercancel", endPointer, true);
    canvas.addEventListener("lostpointercapture", endPointer, true);
    window.addEventListener("blur", () => finishDrag(true));
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !gesture) return;
      finishDrag(true);
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);

    if (showcase) overview();
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    resize();

    function setCamera(eye, target) {
      transition = null;
      camera.position.fromArray(eye);
      controls.target.fromArray(target);
      controls.update();
      dirty = true;
    }

    function overview() {
      camera.position.set(8.3, 8.45, 17.65);
      controls.target.set(0, 2.45, 0);
      if (analysis?.sections.length) {
        const { bounds, margin } = machineBounds();
        if (margin > 1.01) {
          camera.position.sub(controls.target).multiplyScalar(margin);
          camera.position.add(bounds.getCenter(controls.target));
        }
      }
      controls.update();
    }

    // Keep the user's viewing direction as the focus follows the latest ball.
    const trackingOffset = new THREE.Vector3();
    function follow(ball, dt) {
      if (!ball) return;
      trackingOffset.subVectors(camera.position, controls.target).setLength(10.5);
      pivot.set(ball.x, ball.y, ball.z);
      const amount = reducedMotion.matches || !dt ? 1 : 1 - Math.exp(-7 * dt);
      controls.target.lerp(pivot, amount);
      camera.position.lerp(stretch.addVectors(pivot, trackingOffset), amount);
    }

    return {
      draw, setAssembly, setIdleRoute, setSelection, setTool, switchView, setCamera,
      lightFor, overview, follow,
      scene, canvas,
      invalidate() { dirty = true; },
    };
  }

  globalThis.MarbleStage = { create };
})();
