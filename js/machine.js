(() => {
  "use strict";

  const UP = [0, 1, 0];

  function create({ THREE, scene }) {
    const {
      BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide,
      ExtrudeGeometry, Group, InstancedMesh, Line, LineBasicMaterial, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
      Object3D, PlaneGeometry, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3, BoxGeometry,
    } = THREE;

    const rig = new Group();
    rig.name = "Birch marble machine";
    scene.add(rig);
    const tracks = new Group();
    const assemblyTracks = new Group();
    const assemblyStands = new Group();
    const rolling = new Group();
    rig.add(tracks, assemblyStands, assemblyTracks, rolling);
    const routeSections = [];
    const assemblyParts = new Map();
    const stock = new Map();
    const marbles = new Map();
    const hardware = [];
    const unitY = new Vector3(...UP);
    const buildMatrix = new Object3D();

    function oak(color, edge = false) {
      const material = new MeshStandardMaterial({ color, roughness: edge ? 0.66 : 0.5, metalness: 0 });
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 timberPoint;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\ntimberPoint = position;");
        const tones = edge
          ? "float grain = sin((timberPoint.z + timberPoint.y * .25) * 120.0 + sin(timberPoint.x * 8.0) * .45);"
          : "float p = timberPoint.x * 4.9 + timberPoint.z * 25.0 + timberPoint.y * 1.3;\nfloat grain = .55 * sin(p + sin(timberPoint.x * 4.0) + sin(timberPoint.y * 3.3)) + .3 * sin(p * 4.6) + .15 * sin(p * 13.0);";
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying vec3 timberPoint;")
          .replace("#include <color_fragment>", "#include <color_fragment>\n" + tones +
            "\ndiffuseColor.rgb *= 1.0 + grain * " + (edge ? ".105" : ".095") + ";");
      };
      material.customProgramCacheKey = () => edge ? "plywood laminations" : "birch face grain";
      return material;
    }

    const birch = oak(0xddaa6a);
    const pale = oak(0xe8be84);
    const golden = oak(0xd49952);
    const cedar = oak(0xb8783f);
    const cut = oak(0x84502e, true);
    const toasted = oak(0xa26439, true);
    const augerFace = oak(0xcd8d49);
    const trackWood = {
      rail: birch, straight: pale, left: golden, right: golden, sweep: golden, wave: pale, helix: golden, loop: pale,
    };
    const dark = new MeshStandardMaterial({ color: 0x392821, roughness: 0.64 });
    const bronze = new MeshStandardMaterial({ color: 0xaf7540, metalness: 0.59, roughness: 0.42 });
    const brass = new MeshStandardMaterial({ color: 0xdca65a, metalness: 0.55, roughness: 0.34 });
    const enamel = new MeshStandardMaterial({ color: 0x53877a, roughness: 0.39 });
    // Each sphere has a continuous band of coloured glass. Twist the pattern in
    // object space so the veins turn with the ball, even on the vertical loop.
    function artGlass({ base, light, vein, id }) {
      const material = new MeshPhysicalMaterial({
        color: base, roughness: 0.15, metalness: 0.17, clearcoat: 1,
        clearcoatRoughness: 0.065, envMapIntensity: 1.55,
      });
      material.onBeforeCompile = (shader) => {
        shader.uniforms.glassLight = { value: new Color(light) };
        shader.uniforms.glassVein = { value: new Color(vein) };
        shader.uniforms.glassTwist = { value: 1 + id % 3 };
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 spherePoint;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nspherePoint = position;");
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>
            varying vec3 spherePoint;
            uniform vec3 glassLight, glassVein;
            uniform float glassTwist;`)
          .replace("#include <color_fragment>", `#include <color_fragment>
            vec3 p = normalize(spherePoint);
            float wave = p.y + .32*sin(3.*p.z + p.x * glassTwist);
            float ribbon = 1. - smoothstep(.0,.30,abs(wave));
            float swirl = 1. - smoothstep(.025,.125,abs(wave-.15));
            float edge = 1. - max(0.,dot(normalize(vViewPosition),normalize(vNormal)));
            diffuseColor.rgb = mix(diffuseColor.rgb,glassLight, .8*ribbon + .18*edge);
            diffuseColor.rgb = mix(diffuseColor.rgb,glassVein,swirl);`)
          .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
            totalEmissiveRadiance += diffuseColor.rgb * .27 + glassLight * edge*edge * .75;`);
      };
      return material;
    }
    const ballColors = globalThis.MarbleBox.marbles.map(artGlass);
    const selectionMaterial = new MeshStandardMaterial({
      color: 0xed735b, roughness: 0.5, emissive: 0xe04b2e, emissiveIntensity: 0.12,
    });
    const noticeMaterial = new MeshStandardMaterial({ color: 0xc77a45, roughness: 0.54 });
    const highlight = new MeshStandardMaterial({
      color: 0xf2cf8a, emissive: 0xa8622a, emissiveIntensity: 0.3, roughness: 0.57, side: DoubleSide,
    });
    const pickMaterial = new LineBasicMaterial({ visible: false });
    const geometry = {
      block: new BoxGeometry(),
      fastener: new CylinderGeometry(1, 1, 1, 16),
      spindle: new CylinderGeometry(1, 1, 1, 24),
      washer: new TorusGeometry(1, 0.12, 8, 20),
      lettering: new PlaneGeometry(1.71, 0.24),
    };
    const marbleRadius = globalThis.MarbleCircuit?.BALL_RADIUS ?? 0.18;
    geometry.marble = new SphereGeometry(marbleRadius, 32, 20);

    function place(parent, geo, material, x = 0, y = 0, z = 0, shadow = true) {
      const mesh = new Mesh(geo, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }

    function roundedShape(width, height, radius) {
      const shape = new Shape();
      const left = -width / 2;
      const right = width / 2;
      const bottom = -height / 2;
      const top = height / 2;
      shape.moveTo(left + radius, bottom);
      shape.lineTo(right - radius, bottom);
      shape.quadraticCurveTo(right, bottom, right, bottom + radius);
      shape.lineTo(right, top - radius);
      shape.quadraticCurveTo(right, top, right - radius, top);
      shape.lineTo(left + radius, top);
      shape.quadraticCurveTo(left, top, left, top - radius);
      shape.lineTo(left, bottom + radius);
      shape.quadraticCurveTo(left, bottom, left + radius, bottom);
      return shape;
    }

    function extrusion(shape, depth, bevel = 0.024) {
      return new ExtrudeGeometry(shape, {
        depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
        bevelSegments: 2, steps: 1, curveSegments: 5,
      });
    }

    function slab(width, length, round, depth, y, face, outer) {
      const mesh = place(rig, extrusion(roundedShape(width, length, round), depth), [face, outer], 0, y, 0);
      mesh.rotation.x = -Math.PI / 2;
      return mesh;
    }

    function box(parent, material, x, y, z, width, height, depth, shadow = true) {
      const mesh = place(parent, geometry.block, material, x, y, z, shadow);
      mesh.scale.set(width, height, depth);
      return mesh;
    }

    function pin(parent, material, x, y, z, radius, length, axis = "y", round = false) {
      const mesh = place(parent, round ? geometry.spindle : geometry.fastener, material, x, y, z, false);
      mesh.scale.set(radius, length, radius);
      if (axis === "z") mesh.rotation.x = Math.PI / 2;
      if (axis === "x") mesh.rotation.z = -Math.PI / 2;
      return mesh;
    }

    function bar(parent, from, to, material, width, depth, round = false, shadow = true) {
      const direction = new Vector3().subVectors(to, from);
      const middle = new Vector3().addVectors(from, to).multiplyScalar(0.5);
      const mesh = place(parent, round ? geometry.spindle : geometry.block, material, ...middle, shadow);
      mesh.quaternion.setFromUnitVectors(unitY, direction.clone().normalize());
      mesh.scale.set(width, direction.length(), depth);
      return mesh;
    }

    function fasten(parent, x, y, z, radius = 0.065, axis = "y") {
      pin(parent, dark, x, y, z, radius * 1.16, 0.025, axis);
      if (axis === "z") z += 0.018;
      else y += 0.018;
      pin(parent, brass, x, y, z, radius, 0.029, axis);
    }

    function frontPlaque() {
      const plaque = place(rig, extrusion(roundedShape(2.21, 0.26, 0.074), 0.022, 0.012), [pale, cut],
        -1.25, 0.105, 3.984, false);
      plaque.name = "Machine nameplate";
      fasten(rig, -2.23, 0.107, 4.019, 0.035, "z");
      fasten(rig, -0.27, 0.107, 4.019, 0.035, "z");
      if (typeof document === "undefined") return;
      const board = document.createElement("canvas");
      board.width = 512;
      board.height = 72;
      const ink = board.getContext("2d");
      if (!ink) return;
      ink.fillStyle = "#59351f";
      ink.font = "900 49px system-ui, sans-serif";
      ink.textAlign = "center";
      ink.textBaseline = "middle";
      ink.fillText("MARBLE RUN", 256, 37);
      const lettering = new CanvasTexture(board);
      lettering.colorSpace = SRGBColorSpace;
      const material = new MeshStandardMaterial({
        map: lettering, transparent: true, depthWrite: false, roughness: 0.83,
      });
      place(rig, geometry.lettering, material, -1.25, 0.105, 4.020, false);
      hardware.push(lettering);
    }

    function mountBase() {
      for (const x of [-4.75, 4.75]) {
        for (const z of [-3.11, 3.11]) {
          pin(rig, dark, x, -0.278, z, 0.37, 0.19, "y", true);
          pin(rig, cedar, x, -0.22, z, 0.395, 0.09, "y", true);
        }
      }
      slab(11.34, 7.88, 0.38, 0.13, -0.215, golden, cut);
      slab(11.43, 7.96, 0.41, 0.048, -0.075, golden, toasted);
      slab(11.38, 7.91, 0.405, 0.15, -0.014, golden, toasted);
      slab(11.30, 7.76, 0.36, 0.11, 0.149, pale, cut);
      slab(11.24, 7.72, 0.34, 0.038, 0.267, birch, pale);
      for (const x of [-5.12, 5.12]) {
        for (const z of [-3.4, 3.4]) fasten(rig, x, 0.304, z, 0.095);
      }
      for (const z of [-3.16, 3.16]) {
        box(rig, cedar, 0, 0.308, z, 9.4, 0.014, 0.014, false);
      }
      for (const x of [-4.69, 4.69]) {
        box(rig, cedar, x, 0.308, 0, 0.015, 0.014, 6.34, false);
      }
      frontPlaque();
      const hatch = place(rig, extrusion(roundedShape(1.19, 0.235, 0.052), 0.018, 0.009), [cedar, cut],
        3.55, 0.088, 3.987, false);
      hatch.name = "Drive service cover";
      fasten(rig, 3.061, 0.086, 4.018, 0.033, "z");
      fasten(rig, 4.037, 0.086, 4.018, 0.033, "z");
      for (const x of [3.38, 3.55, 3.72]) {
        box(rig, dark, x, 0.081, 4.017, 0.058, 0.067, 0.025, false);
      }
    }

    function cog(parent, x, y, z, radius, teeth, depth, face) {
      const wheel = new Group();
      wheel.position.set(x, y, z);
      const shape = new Shape();
      const tooth = Math.PI * 2 / teeth;
      const profile = [[0, 0.87], [0.16, 0.87], [0.30, 1], [0.68, 1], [0.82, 0.87]];
      for (let i = 0; i < teeth; i += 1) {
        profile.forEach(([fraction, ratio], index) => {
          const a = (i + fraction) * tooth;
          const px = Math.cos(a) * radius * ratio;
          const py = Math.sin(a) * radius * ratio;
          if (i === 0 && index === 0) shape.moveTo(px, py);
          else shape.lineTo(px, py);
        });
      }
      shape.closePath();
      const holes = Math.max(3, Math.min(5, Math.round(radius * 8)));
      for (let i = 0; i < holes; i += 1) {
        const a = Math.PI * 2 * i / holes;
        const window = new THREE.Path();
        const holeRadius = radius * 0.15;
        window.absarc(Math.cos(a) * radius * 0.50, Math.sin(a) * radius * 0.50, holeRadius,
          0, Math.PI * 2, true);
        shape.holes.push(window);
      }
      place(wheel, extrusion(shape, depth, 0.016), [face, cut], 0, 0, -depth / 2);
      pin(wheel, toasted, 0, 0, depth / 2 + 0.018, radius * 0.24, 0.038, "z");
      pin(wheel, bronze, 0, 0, depth / 2 + 0.049, radius * 0.146, 0.046, "z");
      fasten(wheel, 0, 0, depth / 2 + 0.078, radius * 0.092, "z");
      parent.add(wheel);
      return wheel;
    }

    function ribbonGeometry(bottom, height, pitch, inner, outer, thickness) {
      const positions = [];
      const faceIndices = [];
      const edgeIndices = [];
      const turns = height / pitch;
      const samples = Math.ceil(turns * 45);
      for (let index = 0; index <= samples; index += 1) {
        const p = index / samples;
        const angle = p * turns * Math.PI * 2;
        const sine = Math.sin(angle);
        const cosine = Math.cos(angle);
        const y = bottom + height * p;
        positions.push(cosine * inner, y, sine * inner, cosine * outer, y, sine * outer);
        positions.push(cosine * inner, y - thickness, sine * inner, cosine * outer, y - thickness, sine * outer);
        if (index === 0) continue;
        const k = index * 4;
        faceIndices.push(
          k - 4, k, k - 3, k - 3, k, k + 1,
          k - 2, k - 1, k + 2, k - 1, k + 3, k + 2,
        );
        edgeIndices.push(
          k - 3, k + 1, k - 1, k - 1, k + 1, k + 3,
          k - 4, k - 2, k, k - 2, k + 2, k,
        );
      }
      const mesh = new BufferGeometry();
      mesh.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
      mesh.setIndex(faceIndices.concat(edgeIndices));
      mesh.addGroup(0, faceIndices.length, 0);
      mesh.addGroup(faceIndices.length, edgeIndices.length, 1);
      mesh.computeVertexNormals();
      return mesh;
    }

    function mountLift() {
      const lift = globalThis.MarbleCircuit?.LIFT ?? { x: -4.2, z: 0.65, bottom: 0.85, top: 5.9 };
      const cx = lift.x - 0.49;
      const cz = lift.z;
      const capHeight = lift.top + 0.34;
      const pitch = lift.pitch ?? 0.78;
      for (const z of [cz - 0.72, cz + 0.69]) {
        box(rig, cut, cx - 0.23, 0.37, z, 0.85, 0.15, 0.39);
        box(rig, pale, cx - 0.23, 0.451, z, 0.82, 0.075, 0.37);
        box(rig, [cut, cut, cut, cut, pale, pale], cx - 0.24, (capHeight + 0.38) / 2, z, 0.27, capHeight - 0.38, 0.19);
        fasten(rig, cx - 0.49, 0.49, z);
        fasten(rig, cx + 0.045, 0.49, z);
      }
      box(rig, [toasted, toasted, pale, cut, birch, birch], cx - 0.10, capHeight, cz, 1.35, 0.22, 1.68);
      box(rig, [toasted, toasted, pale, cut, birch, birch], cx - 0.12, 0.57, cz - 0.12, 1.42, 0.19, 1.44);
      for (const z of [cz - 0.59, cz + 0.56]) fasten(rig, cx - 0.25, capHeight + 0.113, z, 0.075);
      const screw = new Group();
      screw.position.set(cx, 0, cz);
      rig.add(screw);
      pin(screw, golden, 0, (lift.top + lift.bottom) / 2, 0, 0.124, lift.top - 0.43, "y", true);
      pin(screw, brass, 0, capHeight, 0, 0.096, 0.30);
      const threadWood = augerFace.clone();
      threadWood.side = DoubleSide;
      threadWood.onBeforeCompile = augerFace.onBeforeCompile;
      threadWood.customProgramCacheKey = augerFace.customProgramCacheKey;
      const threadCut = cut.clone();
      threadCut.side = DoubleSide;
      threadCut.onBeforeCompile = cut.onBeforeCompile;
      threadCut.customProgramCacheKey = cut.customProgramCacheKey;
      place(screw, ribbonGeometry(lift.bottom - 0.15, lift.top - lift.bottom + 0.05, pitch, 0.086, 0.65, 0.086),
        [threadWood, threadCut]);
      for (const offset of [-0.22, 0.21]) {
        const guide = lift.x + 0.115;
        const start = new Vector3(guide, lift.bottom - 0.14, cz + offset);
        const end = new Vector3(guide, lift.top + 0.035, cz + offset);
        bar(rig, start, end, brass, 0.032, 0.032, true, false);
        box(rig, golden, lift.x - 0.015, capHeight - 0.13, cz + offset, 0.34, 0.13, 0.115);
        box(rig, golden, lift.x - 0.007, lift.bottom - 0.10, cz + offset, 0.38, 0.115, 0.118);
      }
      const frontZ = cz + 0.82;
      const motor = cog(rig, cx - 0.22, 1.69, frontZ, 0.73, 22, 0.176, golden);
      const backWheel = cog(motor, 0, 0, -0.149, 0.59, 18, 0.086, cedar);
      backWheel.rotation.z = 0.11;
      const driven = cog(rig, cx + 0.75, 1.25, frontZ, 0.43, 13, 0.143, pale);
      const crank = new Group();
      crank.position.set(-0.43, 0.03, 0.16);
      motor.add(crank);
      pin(crank, bronze, 0, 0, 0, 0.124, 0.21, "z", true);
      pin(crank, toasted, 0, 0, 0.135, 0.095, 0.135, "z", true);
      pin(crank, enamel, 0, 0, 0.211, 0.078, 0.023, "z", true);
      const topWheel = cog(rig, cx, capHeight - 0.27, cz + 0.60, 0.263, 9, 0.084, pale);
      const anchor = new Vector3(cx - 0.38, 0.41, cz + 1.15);
      const stand = new Vector3(cx - 0.38, 1.62, cz + 0.68);
      bar(rig, anchor, stand, toasted, 0.14, 0.15);
      box(rig, birch, cx - 0.38, 0.36, cz + 1.16, 0.56, 0.13, 0.31);
      return { screw, motor, driven, topWheel, pitch, speed: lift.speed ?? 1.82 };
    }

    // Rail frames stay level (side = tangent × up) wherever the track runs
    // mostly horizontally. On steep stretches, such as the legs of a vertical
    // loop, that cross product shrinks and swings into the loop plane, which
    // folds both rails onto one line; there the side vector is carried along
    // from the previous frame instead, and blended back to level afterwards.
    const smoothstep = (edge0, edge1, value) => {
      const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
      return t * t * (3 - 2 * t);
    };
    function railFrames(points) {
      let lastSide = null;
      return points.map((value, index) => {
        const point = new Vector3(...value);
        const before = points[Math.max(0, index - 1)];
        const after = points[Math.min(points.length - 1, index + 1)];
        const tangent = new Vector3(after[0] - before[0], after[1] - before[1], after[2] - before[2]).normalize();
        const level = new Vector3().crossVectors(tangent, unitY);
        const flatness = level.length();
        let side;
        if (!lastSide) {
          side = flatness > 0.0001 ? level.divideScalar(flatness) : new Vector3(0, 0, 1);
        } else {
          side = lastSide.clone().addScaledVector(tangent, -lastSide.dot(tangent));
          if (side.lengthSq() < 0.00000001) side.copy(lastSide);
          side.normalize();
          if (flatness > 0.0001) {
            level.divideScalar(flatness);
            if (level.dot(side) < 0) level.negate();
            side.lerp(level, smoothstep(0.2, 0.8, flatness));
            side.addScaledVector(tangent, -side.dot(tangent)).normalize();
          }
        }
        lastSide = side;
        const below = new Vector3().crossVectors(tangent, side).normalize();
        return { point, tangent, side, below };
      });
    }

    function railGeometry(frames, sign) {
      const profile = [[-0.06, -0.035], [-0.04, -0.061], [0.04, -0.061], [0.06, -0.035],
        [0.06, 0.041], [0.034, 0.066], [-0.034, 0.066], [-0.06, 0.041]];
      const positions = [];
      const indices = [];
      frames.forEach(({ point, below, side }, index) => {
        profile.forEach(([cross, down], edge) => {
          const vector = point.clone().addScaledVector(side, cross + sign * 0.137).addScaledVector(below, down + 0.188);
          positions.push(...vector);
          if (index === 0) return;
          const next = (edge + 1) % profile.length;
          const ring = index * profile.length;
          indices.push(ring + edge, ring - profile.length + edge, ring + next,
            ring + next, ring - profile.length + edge, ring - profile.length + next);
        });
      });
      const last = (frames.length - 1) * profile.length;
      for (let i = 1; i < profile.length - 1; i += 1) {
        indices.push(0, i + 1, i, last, last + i, last + i + 1);
      }
      const geo = new BufferGeometry();
      geo.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    }

    function sampleEvenly(frames, spacing, firstDistance = spacing / 2) {
      const collected = [];
      let travelled = 0;
      let next = firstDistance;
      for (let i = 1; i < frames.length; i += 1) {
        travelled += frames[i].point.distanceTo(frames[i - 1].point);
        if (travelled < next) continue;
        collected.push(frames[i]);
        next += spacing;
      }
      return collected;
    }

    function buildSleepers(group, frames) {
      const sleepers = sampleEvenly(frames, 0.47);
      if (!sleepers.length) return;
      const rows = new InstancedMesh(geometry.block, toasted, sleepers.length);
      rows.castShadow = true;
      rows.receiveShadow = true;
      group.add(rows);
      sleepers.forEach(({ point, side, below }, index) => {
        buildMatrix.position.copy(point).addScaledVector(below, 0.231);
        buildMatrix.quaternion.setFromUnitVectors(unitY, side);
        buildMatrix.scale.set(0.104, 0.465, 0.103);
        buildMatrix.updateMatrix();
        rows.setMatrixAt(index, buildMatrix.matrix);
      });
      rows.instanceMatrix.needsUpdate = true;
    }

    function addSupport(group, frame, variant) {
      const top = frame.point.clone().addScaledVector(frame.below, 0.272);
      if (top.y < 0.57) return;
      const foot = top.clone();
      foot.y = 0.35;
      const sign = variant % 2 ? 1 : -1;
      const base = foot.clone().addScaledVector(frame.side, sign * (top.y > 2 ? 0.31 : 0.17));
      base.y = 0.35;
      box(group, cut, base.x, 0.355, base.z, 0.53, 0.095, 0.43);
      box(group, birch, base.x, 0.418, base.z, 0.5, 0.061, 0.40);
      bar(group, base, top, [cut, cut, cut, cut, pale, pale], 0.155, 0.157);
      if (top.y > 1.55) {
        const diagonal = top.clone().lerp(foot, 0.50).addScaledVector(frame.tangent, 0.42);
        diagonal.y = Math.max(diagonal.y, 0.67);
        const secondFoot = base.clone().addScaledVector(frame.tangent, 0.34);
        secondFoot.y = 0.36;
        bar(group, secondFoot, diagonal, cedar, 0.095, 0.115);
        bar(group, diagonal, top, pale, 0.113, 0.118);
      }
      fasten(group, base.x + 0.16, 0.46, base.z, 0.045);
      fasten(group, base.x - 0.16, 0.46, base.z, 0.045);
      const bridge = new Vector3().copy(top).addScaledVector(frame.side, -0.24);
      const other = new Vector3().copy(top).addScaledVector(frame.side, 0.24);
      bar(group, bridge, other, golden, 0.145, 0.139);
      return { base, top };
    }

    function braceFrame(group, first, second) {
      if (!first || !second) return;
      const ceiling = Math.min(first.top.y, second.top.y) - 0.37;
      if (ceiling < 1.65) return;
      const atHeight = ({ base, top }, y) => base.clone().lerp(top, (y - base.y) / (top.y - base.y));
      const floor = 0.52;
      const shelf = floor + (ceiling - floor) * 0.45;
      const firstFoot = atHeight(first, floor);
      const secondFoot = atHeight(second, floor);
      const firstMid = atHeight(first, shelf);
      const secondMid = atHeight(second, shelf);
      const firstHigh = atHeight(first, ceiling);
      const secondHigh = atHeight(second, ceiling);
      const plywood = [toasted, toasted, cut, cut, birch, birch];
      bar(group, firstFoot, secondFoot, cedar, 0.17, 0.12);
      bar(group, firstMid, secondMid, golden, 0.125, 0.115);
      bar(group, firstHigh, secondHigh, pale, 0.145, 0.125);
      const normal = new Vector3().subVectors(secondFoot, firstFoot).cross(unitY).normalize();
      const offset = (point, side) => point.clone().addScaledVector(normal, side * 0.057);
      bar(group, offset(firstMid, 1), offset(secondHigh, 1), plywood, 0.148, 0.114);
      bar(group, offset(secondMid, -1), offset(firstHigh, -1), plywood, 0.148, 0.114);
      bar(group, firstFoot, secondMid, plywood, 0.141, 0.107);
      const center = firstMid.clone().lerp(secondHigh, 0.5);
      const columnBolt = place(group, geometry.fastener, brass, ...offset(center, 1.95), false);
      columnBolt.quaternion.setFromUnitVectors(unitY, normal);
      columnBolt.scale.set(0.054, 0.041, 0.054);
    }

    function buildTrack(section) {
      const group = new Group();
      tracks.add(group);
      if (section.points.length < 2) {
        const anchor = section.anchor;
        if (anchor?.length === 3) {
          const gap = pin(group, noticeMaterial, anchor[0], 0.319, anchor[2], 0.24, 0.03);
          gap.castShadow = false;
        }
        return { group, marker: null };
      }
      const frames = railFrames(section.points);
      const face = trackWood[section.key] ?? birch;
      for (const side of [-1, 1]) {
        const material = face.clone();
        material.side = DoubleSide;
        material.onBeforeCompile = face.onBeforeCompile;
        material.customProgramCacheKey = face.customProgramCacheKey;
        const rail = place(group, railGeometry(frames, side), material);
        rail.userData.ownedGeometry = true;
        rail.userData.ownedMaterial = true;
      }
      buildSleepers(group, frames);
      const supports = section.key === "loop"
        ? [frames[Math.round(frames.length * 0.11)], frames[Math.round(frames.length * 0.89)]]
        : [frames[Math.round(frames.length * 0.34)], frames[Math.round(frames.length * 0.72)]];
      const stands = supports.map((frame, index) => addSupport(group, frame, section.index + index));
      if (section.index < 2) braceFrame(group, ...stands);
      const markerFrame = frames[Math.round(frames.length * 0.48)];
      const marker = place(group, geometry.washer, selectionMaterial, ...markerFrame.point, false);
      marker.rotation.x = -Math.PI / 2;
      marker.scale.setScalar(0.33);
      marker.visible = false;
      return { group, marker };
    }

    function stockTrack(type, key, points) {
      const cached = stock.get(type);
      if (cached) return cached;
      const frames = railFrames(points);
      const face = trackWood[key] ?? birch;
      const material = face.clone();
      material.side = DoubleSide;
      material.onBeforeCompile = face.onBeforeCompile;
      material.customProgramCacheKey = face.customProgramCacheKey;
      const pick = new BufferGeometry().setFromPoints(frames.map(({ point }) => point));
      pick.computeBoundingSphere();
      const entry = {
        frames,
        material,
        rails: [-1, 1].map((side) => railGeometry(frames, side)),
        pick,
      };
      stock.set(type, entry);
      return entry;
    }

    function buildAssemblyPart(piece, section) {
      const shape = stockTrack(piece.type, section.key, section.localPoints);
      const group = new Group();
      const base = new Group();
      assemblyTracks.add(group);
      assemblyStands.add(base);
      const rails = shape.rails.map((rail) => place(group, rail, shape.material));
      buildSleepers(group, shape.frames);
      const pick = new Line(shape.pick, pickMaterial);
      pick.userData.pieceId = piece.id;
      group.add(pick);

      // A loop is held at its low entry and exit runs, never on the ring itself.
      const standPositions = section.key === "loop" ? [0.12, 0.9]
        : pick.geometry.boundingSphere.radius < 1.05 ? [0.5] : [0.31, 0.77];
      const stands = standPositions.map((fraction) => {
        const frame = shape.frames[Math.round(fraction * (shape.frames.length - 1))];
        const stem = box(base, [cut, cut, cut, cut, pale, pale], 0, 0, 0, 0.105, 1, 0.105);
        const foot = box(base, cedar, 0, 0, 0, 0.29, 0.064, 0.27);
        return { stem, foot, mount: frame.point.clone().addScaledVector(frame.below, 0.28) };
      });
      return { group, base, rails, pick, stands, shape, type: piece.type };
    }

    const standTop = new Vector3();
    function updateAssemblyPart(entry, piece) {
      const { group } = entry;
      if (group.position.x === piece.x && group.position.y === piece.y && group.position.z === piece.z &&
          group.rotation.y === piece.yaw && entry.placed) return;
      group.position.set(piece.x, piece.y, piece.z);
      group.rotation.y = piece.yaw;
      entry.placed = true;
      for (const { stem, foot, mount } of entry.stands) {
        standTop.copy(mount).applyAxisAngle(unitY, piece.yaw).add(group.position);
        const onPlatform = Math.abs(standTop.x) < 5.5 && Math.abs(standTop.z) < 3.78;
        const bottom = onPlatform ? 0.298 : -0.364;
        const length = standTop.y - bottom;
        stem.visible = foot.visible = length > 0.21;
        if (!stem.visible) continue;
        stem.position.set(standTop.x, bottom + length / 2, standTop.z);
        stem.scale.y = length;
        stem.rotation.y = foot.rotation.y = piece.yaw;
        foot.position.set(standTop.x, bottom + 0.036, standTop.z);
      }
    }

    function removeAssemblyPart(entry) {
      disposeGroup(entry.group);
      entry.base.removeFromParent();
    }

    function disposeGroup(group) {
      group.traverse((object) => {
        if (object.userData.ownedGeometry) object.geometry.dispose();
        if (object.userData.ownedMaterial) object.material.dispose();
        if (object.isInstancedMesh) object.dispose();
      });
      group.removeFromParent();
    }

    function select(index) {
      routeSections.forEach(({ marker }, position) => {
        if (marker) marker.visible = position === index;
      });
    }

    function setRoute(route, { editing = false, selected = -1 } = {}) {
      tracks.visible = true;
      assemblyTracks.visible = assemblyStands.visible = false;
      routeSections.forEach(({ group }) => disposeGroup(group));
      routeSections.length = 0;
      route.sections.forEach((section) => routeSections.push(buildTrack(section)));
      select(editing ? selected : -1);
    }

    function setAssembly(pieces, sections, selected) {
      tracks.visible = false;
      assemblyTracks.visible = assemblyStands.visible = true;
      const localSections = new Map(sections.map((section) => [section.id, section]));
      const keep = new Set();
      for (const piece of pieces) {
        const section = localSections.get(piece.id);
        if (!section?.localPoints || section.localPoints.length < 2) continue;
        keep.add(piece.id);
        let entry = assemblyParts.get(piece.id);
        if (entry?.type !== piece.type) {
          if (entry) removeAssemblyPart(entry);
          entry = buildAssemblyPart(piece, section);
          assemblyParts.set(piece.id, entry);
        }
        updateAssemblyPart(entry, piece);
      }
      for (const [id, entry] of assemblyParts) {
        if (keep.has(id)) continue;
        removeAssemblyPart(entry);
        assemblyParts.delete(id);
      }
      setAssemblySelection(selected);
    }

    function setAssemblySelection(selected) {
      for (const [id, entry] of assemblyParts) {
        for (const rail of entry.rails) rail.material = id === selected ? highlight : entry.shape.material;
      }
    }

    function getAssemblyPickables() {
      if (!assemblyTracks.visible) return [];
      rig.updateMatrixWorld(true);
      return Array.from(assemblyParts.values(), ({ pick }) => pick);
    }

    function makeMarble(palette) {
      const group = new Group();
      rolling.add(group);
      place(group, geometry.marble, ballColors[palette % ballColors.length]);
      group.rotation.set(0.55 + palette * 0.21, palette * 1.4, 0.27 + palette * 0.6);
      return { group, seen: false, palette };
    }

    mountBase();
    const lift = mountLift();
    let liftTurns = 0;
    const velocity = new Vector3();
    const spinAxis = new Vector3();
    function update(balls, _elapsedSeconds, dt, running) {
      if (running) liftTurns += (Number.isFinite(dt) ? dt : 0) * lift.speed / lift.pitch;
      liftTurns %= 360;
      lift.screw.rotation.y = liftTurns * Math.PI * 2;
      lift.motor.rotation.z = liftTurns * Math.PI * 0.78;
      lift.driven.rotation.z = -lift.motor.rotation.z * 22 / 13 + 0.13;
      lift.topWheel.rotation.z = -liftTurns * Math.PI * 0.94;

      for (const marble of marbles.values()) marble.seen = false;
      for (const ball of balls) {
        let marble = marbles.get(ball.id);
        if (!marble || marble.palette !== ball.palette) {
          marble?.group.removeFromParent();
          marble = makeMarble(ball.palette);
          marble.group.position.set(ball.x, ball.y, ball.z);
          marbles.set(ball.id, marble);
        }
        const { group } = marble;
        velocity.set(ball.x - group.position.x, ball.y - group.position.y, ball.z - group.position.z);
        spinAxis.crossVectors(unitY, velocity);
        if (spinAxis.lengthSq() > 0.000001) {
          group.rotateOnWorldAxis(spinAxis.normalize(), Math.min(velocity.length() / marbleRadius, 1.25));
        } else if (ball.phase === "lift") {
          group.rotateY(Math.min(Math.abs(velocity.y) * 1.2, 0.4));
        }
        group.position.set(ball.x, ball.y, ball.z);
        marble.seen = true;
      }
      for (const [id, marble] of marbles) {
        if (marble.seen) continue;
        marble.group.removeFromParent();
        marbles.delete(id);
      }
    }

    function dispose() {
      routeSections.forEach(({ group }) => disposeGroup(group));
      for (const entry of assemblyParts.values()) removeAssemblyPart(entry);
      assemblyParts.clear();
      const allGeometries = new Set(Object.values(geometry));
      const materials = new Set([highlight, pickMaterial, ...ballColors]);
      for (const { rails, pick, material } of stock.values()) {
        for (const rail of rails) allGeometries.add(rail);
        allGeometries.add(pick);
        materials.add(material);
      }
      rig.traverse((object) => {
        if (!object.isMesh) return;
        allGeometries.add(object.geometry);
        for (const material of [object.material].flat()) materials.add(material);
      });
      allGeometries.forEach((item) => item.dispose());
      materials.forEach((item) => item.dispose());
      hardware.forEach((item) => item?.dispose());
      rig.removeFromParent();
    }

    return Object.freeze({ setRoute, setSelection: select, setAssembly, setAssemblySelection, getAssemblyPickables, update, dispose });
  }

  globalThis.MarbleMachine = Object.freeze({ create });
})();
