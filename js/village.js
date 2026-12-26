// Miniatures for the three stock circuits, kept off the editable work surface.
// One instanced draw per shape, including the cutouts, doors and painted trim.
(() => {
  "use strict";
  function build(THREE, place) {
    const snow = place === "night", coast = place === "sea";
    const group = new THREE.Group();
    const shapes = {
      block: new THREE.BoxGeometry(),
      round: new THREE.CylinderGeometry(1, 1, 1, 16),
      cone: new THREE.ConeGeometry(1, 1, 8),
      bead: new THREE.SphereGeometry(1, 14, 10),
      lamp: new THREE.BoxGeometry(),
    };
    const batches = new Map();
    const pose = new THREE.Object3D();
    // Local soft light around each lamp, without an extra lighting pass.
    const halo = document.createElement("canvas");
    halo.width = halo.height = 64;
    const ink = halo.getContext("2d");
    const bloom = ink.createRadialGradient(32, 32, 0, 32, 32, 32);
    bloom.addColorStop(0, "#ffcd64ae");
    bloom.addColorStop(.32, "#ff8a2342");
    bloom.addColorStop(1, "#ff6b0000");
    ink.fillStyle = bloom;
    ink.fillRect(0, 0, 64, 64);
    const glowMaterial = new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(halo), blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false, opacity: snow ? 1 : .65,
    });
    function light(x, y, z, diameter) {
      const lamp = new THREE.Sprite(glowMaterial);
      lamp.position.set(x, y + .31, z);
      lamp.scale.setScalar(diameter);
      group.add(lamp);
    }
    const wood = 0x8b492a, dark = 0x452520, ivory = 0xffe8bd, red = 0xb33223, gold = 0xf8bb52;
    const pine = snow ? 0x165565 : 0x18715b;
    function tile(kind, color, x, y, z, w, h, d, angle = 0, tilt = 0) {
      pose.position.set(x, y + .31, z);
      pose.rotation.set(tilt, 0, angle);
      pose.scale.set(w,h,d);
      pose.updateMatrix();
      if (!batches.has(kind)) batches.set(kind, []);
      batches.get(kind).push({ color, matrix: pose.matrix.clone() });
    }
    const block = (...args) => tile("block", ...args);
    const pin = (color,x,y,z,r,h) => tile("round",color,x,y,z,r,h,r);
    const glow = (x,y,z,w,h,d) => tile("lamp",0xffdb70,x,y,z,w,h,d);
    function cedar(x,z,s) {
      pin(wood,x,.2*s,z,.065*s,.4*s);
      for (let i=0; i<3; i++) {
        const r = (.32-.055*i)*s;
        const y = (.46+.235*i)*s;
        tile("cone", i === 1 ? 0x286957 : pine,x,y,z,r,.62*s,r);
        if (snow) tile("cone",0xf0f8ff,x,y+.075*s,z,r*.84,.53*s,r*.84);
      }
    }
    function cabin(x,z,s) {
      block(wood,x,.36*s,z,1.18*s,.71*s,.81*s);
      block(dark,x,.083*s,z,1.26*s,.12*s,.92*s);
      block(wood,x,.706*s,z,.76*s,.76*s,.80*s,Math.PI/4);
      for (const side of [-1,1]) {
        const a = -side*.69;
        block(red,x+.33*side*s,.919*s,z,.92*s,.13*s,1.06*s,a);
        if (snow) block(0xf3f5ff,x+.34*side*s,.975*s,z,.92*s,.07*s,1.08*s,a);
        const wx = x+.357*side*s;
        block(dark,wx,.445*s,z+.415*s,.28*s,.31*s,.03*s);
        glow(wx,.445*s,z+.434*s,.207*s,.234*s,.02*s);
        block(wood,wx,.445*s,z+.45*s,.025*s,.25*s,.016*s);
        block(wood,wx,.445*s,z+.45*s,.22*s,.024*s,.016*s);
        glow(x+side*.596*s,.43*s,z,.02*s,.21*s,.22*s);
      }
      block(dark,x,.318*s,z+.43*s,.24*s,.48*s,.06*s);
      glow(x,.78*s,z+.41*s,.115*s,.115*s,.033*s);
      block(dark,x+.38*s,1.07*s,z-.16*s,.15*s,.45*s,.16*s);
      block(wood,x+.38*s,1.295*s,z-.16*s,.2*s,.075*s,.20*s);
    }
    function lantern(x,z,h) {
      pin(dark,x,.052,z,.15,.104);
      pin(gold,x,.12,z,.094,.075);
      pin(dark,x,h*.5,z,.04,h);
      pin(gold,x,h,z,.123,.07);
      glow(x,h+.14,z,.157,.24,.157);
      light(x,h+.14,z,.92);
      tile("cone",dark,x,h+.33,z,.18,.16,.18);
      pin(gold,x,h+.414,z,.031,.075);
    }
    if (coast) {
      // A striped harbour light and two fishermen's cottages.
      const x=-1.1,z=-.48;
      for (let i=0; i<5; i++) pin(i%2 ? red : ivory,x,.195+i*.38,z,.4-i*.032,.38);
      pin(dark,x,1.96,z,.427,.128);
      pin(red,x,2.05,z,.285,.05);
      glow(x,2.27,z,.34,.4,.34);
      light(x,2.27,z,1.65);
      for (const u of [-.19,.19]) for (const v of [-.19,.19]) pin(dark,x+u,2.27,z+v,.023,.46);
      tile("cone",red,x,2.61,z,.41,.31,.41);
      pin(gold,x,2.8,z,.04,.19);
      cabin(.28,-.58,.84);
      cabin(1.34,-.28,.65);
      cedar(-2,-.47,.98);
    } else if (snow) {
      cabin(-.76,-.52,1.23);
      cabin(.78,-.28,.83);
      cedar(-2.1,-.55,1.42);
      cedar(-1.78,.14,.87);
      cedar(.27,-1.03,1.59);
      cedar(1.71,-.26,1.08);
      cedar(2.1,-.02,.82);
    } else {
      // The little mountain train, with sleepers, headlights and flanged wheels.
      for (let i=0;i<17;i++) block(wood,i*.23-2,.04,.07,.1,.08,.73);
      for (const z of [-.15,.28]) block(dark,-.16,.104,z,4,.066,.05);
      for (const x of [-1.03,.65]) {
        block(red,x,.62,.07,1.6,.75,.69);
        block(ivory,x,.518,.07,1.62,.09,.7);
        block(dark,x,1,.07,1.71,.1,.82);
        for (let i=-2;i<3;i++) glow(x+i*.29,.75,.42,.216,.237,.02);
        for (const u of [-.58,-.29,.29,.58]) {
          tile("round",dark,x+u,.274,.356,.14,.11,.14,0,Math.PI/2);
          tile("round",gold,x+u,.274,.415,.063,.031,.063,0,Math.PI/2);
        }
      }
      glow(1.46,.7,.07,.03,.26,.54);
      cedar(-2.27,-.5,1.14);
      cedar(-.72,-1,1.66);
      cedar(.1,-.91,1.18);
      cedar(1.85,-.64,1.47);
    }
    cedar(-4.64,2.58,1.15);
    cedar(-4.01,2.95,.73);
    cedar(4.66,-2.79,1.25);
    cedar(4.05,-2.91,.94);
    lantern(4.68,2.87,1.13);
    lantern(-2.82,3.06,.75);
    lantern(-3.1,-2.9,1.18);
    // A brass-capped beacon above the screw lift.
    pin(wood,-4.78,6.11,.65,.43,.135);
    pin(gold,-4.78,6.21,.65,.32,.08);
    glow(-4.78,6.425,.65,.35,.355,.35);
    light(-4.78,6.425,.65,1.85);
    for (const x of [-4.98,-4.58]) for (const z of [.45,.85]) pin(wood,x,6.45,z,.027,.44);
    tile("cone",coast ? red : pine,-4.78,6.8,.65,.58,.42,.58);
    tile("bead",gold,-4.78,7.05,.65,.09,.11,.09);
    const paint = new THREE.MeshStandardMaterial({roughness:.5});
    const lit = new THREE.MeshBasicMaterial({toneMapped:false});
    for (const [kind, instances] of batches) {
      const mesh = new THREE.InstancedMesh(shapes[kind], kind === "lamp" ? lit : paint, instances.length);
      mesh.castShadow = mesh.receiveShadow = kind !== "lamp";
      instances.forEach(({ color, matrix }, i) => {
        mesh.setColorAt(i,new THREE.Color(color));
        mesh.setMatrixAt(i,matrix);
      });
      group.add(mesh);
    }
    return group;
  }
  globalThis.MarbleVillage = {build};
})();
