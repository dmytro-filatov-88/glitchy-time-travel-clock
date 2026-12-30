(() => {
  'use strict';

  // =========================================================================
  // 1. WebGL Raymarched Grandfather Clock & Temporal Vortex
  // =========================================================================
  const canvas = document.getElementById('gl-canvas');
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false
  });

  if (!gl) {
    document.body.innerHTML =
      '<div style="display:grid;place-items:center;height:100vh;color:#e0f2fe;font-family:sans-serif;text-align:center;padding:24px;">' +
      '<div><h1>WebGL Unavailable</h1><p style="opacity:0.7;margin-top:8px;">This raymarched temporal clock requires WebGL support.</p></div></div>';
    return;
  }

  const VERT_SRC = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision highp float;

    varying vec2 vUv;

    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uClockMinutes;
    uniform float uHourAngle;
    uniform float uMinuteAngle;
    uniform float uSecondAngle;
    uniform float uPendulumAngle;
    uniform float uWarp;
    uniform float uGlitch;
    uniform float uReverse;
    uniform vec2 uCamOrbit;
    uniform float uZoom;
    uniform float uTheme;
    uniform float uSingularity;
    uniform float uHoverHand;

    #define PI 3.14159265359
    #define TAU 6.28318530718

    mat2 rot(float a) {
      float s = sin(a), c = cos(a);
      return mat2(c, -s, s, c);
    }

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float sdRoundBox(vec3 p, vec3 b, float r) {
      vec3 q = abs(p) - b;
      return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
    }

    float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
      vec3 pa = p - a, ba = b - a;
      float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
      return length(pa - ba * h) - r;
    }

    float sdTorus(vec3 p, vec2 t) {
      vec2 q = vec2(length(p.xy) - t.x, p.z);
      return length(q) - t.y;
    }

    float sdCylinderZ(vec3 p, float r, float h) {
      vec2 d = abs(vec2(length(p.xy), p.z)) - vec2(r, h);
      return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
    }

    float sdCylinderY(vec3 p, float r, float h) {
      vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
      return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
    }

    float smin(float a, float b, float k) {
      float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
      return mix(b, a, h) - k * h * (1.0 - h);
    }

    // Procedural Neon Gear SDF in XY plane
    float sdGear(vec3 p, float radius, float thickness, float teeth, float spin, float warpBend) {
      vec3 gp = p;
      // Bend gear face along spacetime warp
      gp.z += warpBend * 0.08 * sin(length(gp.xy) * 14.0 - uTime * 3.0);
      gp.xy = rot(spin) * gp.xy;

      float r = length(gp.xy);
      float ang = atan(gp.y, gp.x);

      // Outer toothed rim
      float toothWave = smoothstep(-0.35, 0.35, sin(ang * teeth));
      float outerR = radius + toothWave * (radius * 0.14);
      float ring = abs(r - outerR * 0.88) - radius * 0.11;
      float innerHub = r - radius * 0.24;

      // Cross spokes
      float spokeAng = mod(ang + PI / 4.0, PI / 2.0) - PI / 4.0;
      float spokes = max(abs(spokeAng) * r - radius * 0.055, r - outerR * 0.84);
      spokes = max(spokes, -(r - radius * 0.20));

      float shape2d = min(min(ring, innerHub), spokes);
      // Hollow out center axle hole slightly
      shape2d = max(shape2d, -(r - radius * 0.08));

      vec2 w = vec2(shape2d, abs(gp.z) - thickness);
      return (min(max(w.x, w.y), 0.0) + length(max(w, 0.0))) * 0.72;
    }

    // Theme Palette: (primary neon, secondary neon, warm brass/highlight)
    void getPalette(out vec3 cPri, out vec3 cSec, out vec3 cBrass, out vec3 cBg) {
      if (uTheme < 0.5) {
        cPri = vec3(0.10, 0.88, 0.98);   // Chronos Cyan
        cSec = vec3(0.55, 0.28, 0.98);   // Deep Cobalt/Violet
        cBrass = vec3(1.00, 0.72, 0.24); // Warm Brass
        cBg = vec3(0.02, 0.04, 0.10);
      } else if (uTheme < 1.5) {
        cPri = vec3(0.95, 0.32, 0.88);   // Paradox Magenta
        cSec = vec3(0.32, 0.78, 1.00);   // Electric Cyan
        cBrass = vec3(0.98, 0.84, 0.45); // Pale Gold
        cBg = vec3(0.05, 0.015, 0.09);
      } else if (uTheme < 2.5) {
        cPri = vec3(1.00, 0.48, 0.12);   // Entropy Solar
        cSec = vec3(0.95, 0.14, 0.36);   // Crimson
        cBrass = vec3(1.00, 0.90, 0.42); // Sunburst
        cBg = vec3(0.06, 0.018, 0.02);
      } else {
        cPri = vec3(0.18, 0.96, 0.62);   // Quantum Emerald
        cSec = vec3(0.22, 0.72, 1.00);   // Arctic Cyan
        cBrass = vec3(0.84, 0.98, 0.92); // Silver Platinum
        cBg = vec3(0.01, 0.05, 0.06);
      }
      if (uSingularity > 0.01) {
        vec3 omega = 0.55 + 0.45 * cos(uTime * 2.5 + vec3(0.0, 2.094, 4.188));
        cPri = mix(cPri, omega, uSingularity * 0.75);
        cSec = mix(cSec, omega.yzx, uSingularity * 0.75);
        cBrass = mix(cBrass, vec3(1.0, 0.95, 0.75), uSingularity * 0.8);
      }
    }

    // Returns vec2(dist, materialId)
    // matId: 1 = obsidian wood cabinet, 2 = brass trim/bezel, 3 = luminous dial/hands,
    //        4 = neon gears, 5 = pendulum, 6 = vortex rings
    vec2 mapScene(vec3 rawP, out float glowAcc, out float gearGlow, out float handGlow) {
      glowAcc = 0.0;
      gearGlow = 0.0;
      handGlow = 0.0;

      // Subtle floating hover of the entire clock
      vec3 p = rawP;
      p.y -= sin(uTime * 1.15) * 0.055;

      // Spacetime warp twist when pulling hands or reversing entropy
      float warpAmt = uWarp;
      float radialDist = length(p.xy);
      float twist = warpAmt * (0.34 * p.y + 0.14 * sin(p.y * 3.0 - uTime * 3.0));
      p.xz = rot(twist) * p.xz;

      // Glitch slice displacement in 3D space
      if (uGlitch > 0.005) {
        float sliceY = floor(p.y * 10.0 + uTime * 16.0);
        float rnd = hash12(vec2(sliceY, floor(uTime * 24.0)));
        if (rnd > 0.72) {
          p.x += (rnd - 0.86) * 0.45 * uGlitch;
          p.z += (hash12(vec2(sliceY, 7.3)) - 0.5) * 0.25 * uGlitch;
        }
      }

      // 1. Grandfather Clock Cabinet
      float body = sdRoundBox(p - vec3(0.0, -0.08, 0.0), vec3(0.46, 1.05, 0.22), 0.035);
      // Base plinth
      float plinth = sdRoundBox(p - vec3(0.0, -1.24, 0.01), vec3(0.60, 0.13, 0.30), 0.03);
      float plinthStep = sdRoundBox(p - vec3(0.0, -1.11, 0.01), vec3(0.53, 0.06, 0.26), 0.02);
      // Top crown / hood
      float hood = sdRoundBox(p - vec3(0.0, 1.02, 0.02), vec3(0.58, 0.12, 0.29), 0.035);
      // Arched pediment at top
      vec3 archP = p - vec3(0.0, 1.14, 0.0);
      float arch = max(sdCylinderZ(archP, 0.44, 0.22), -archP.y);
      float cabinet = min(min(body, min(plinth, plinthStep)), min(hood, arch));

      // Side fluted columns
      vec3 colP = vec3(abs(p.x) - 0.47, p.y + 0.06, abs(p.z) - 0.19);
      float columns = sdCylinderY(colP, 0.055, 0.94);
      cabinet = smin(cabinet, columns, 0.02);

      // Carve dial recess & lower pendulum bay
      vec3 dialCenter = vec3(0.0, 0.54, 0.23);
      float dialRecess = sdCylinderZ(p - vec3(0.0, 0.54, 0.22), 0.37, 0.12);
      float bayRecess = sdRoundBox(p - vec3(0.0, -0.45, 0.12), vec3(0.28, 0.46, 0.22), 0.04);
      cabinet = max(cabinet, -dialRecess);
      cabinet = max(cabinet, -bayRecess);

      float minD = cabinet;
      float matId = 1.0;

      // 2. Brass Trim & Glowing Bezel Ring
      float bezel = sdTorus(p - dialCenter, vec2(0.39, 0.032));
      float innerRing = sdTorus(p - vec3(0.0, 0.54, 0.16), vec2(0.34, 0.014));
      // Crown finial orb on top
      float finial = length(p - vec3(0.0, 1.63, 0.0)) - 0.075;
      float brass = min(min(bezel, innerRing), finial);

      // Bay frame trim
      vec3 bayFrameP = p - vec3(0.0, -0.45, 0.23);
      float bayOuter = sdRoundBox(bayFrameP, vec3(0.31, 0.49, 0.02), 0.045);
      float bayInner = sdRoundBox(bayFrameP, vec3(0.27, 0.45, 0.06), 0.035);
      float bayFrame = max(bayOuter, -bayInner);
      brass = min(brass, bayFrame);

      if (brass < minD) {
        minD = brass;
        matId = 2.0;
      }

      // 3. Dial Face & 12 Hour Markers
      vec3 dp = p - vec3(0.0, 0.54, 0.14);
      float dialPlate = sdCylinderZ(dp, 0.36, 0.02);
      if (dialPlate < minD) {
        minD = dialPlate;
        matId = 1.0;
      }

      // 12 radial luminous hour ticks
      float dpR = length(dp.xy);
      float dpA = atan(dp.y, dp.x);
      float tickA = mod(dpA + PI / 12.0, PI / 6.0) - PI / 12.0;
      vec2 tickXY = vec2(cos(tickA), sin(tickA)) * dpR;
      float tickBox = max(abs(tickXY.x - 0.305) - 0.028, abs(tickXY.y) - 0.008);
      float ticks = max(tickBox, abs(dp.z - 0.03) - 0.01);
      glowAcc += 0.004 / (abs(ticks) + 0.012);
      if (ticks < minD) {
        minD = ticks;
        matId = 3.0;
      }

      // 4. Clock Hands (Hour, Minute, Second) + Pinion
      vec2 hDir = vec2(sin(uHourAngle), cos(uHourAngle));
      vec2 mDir = vec2(sin(uMinuteAngle), cos(uMinuteAngle));
      vec2 sDir = vec2(sin(uSecondAngle), cos(uSecondAngle));

      vec3 dOriginH = vec3(0.0, 0.54, 0.205);
      vec3 dOriginM = vec3(0.0, 0.54, 0.228);
      vec3 dOriginS = vec3(0.0, 0.54, 0.246);

      float hourHand = sdCapsule(p, dOriginH - vec3(hDir * 0.03, 0.0), dOriginH + vec3(hDir * 0.19, 0.0), 0.020);
      float minuteHand = sdCapsule(p, dOriginM - vec3(mDir * 0.04, 0.0), dOriginM + vec3(mDir * 0.31, 0.0), 0.014);
      float secondHand = sdCapsule(p, dOriginS - vec3(sDir * 0.07, 0.0), dOriginS + vec3(sDir * 0.33, 0.0), 0.006);
      float pinion = sdCylinderZ(p - vec3(0.0, 0.54, 0.225), 0.032, 0.035);

      float hands = min(min(hourHand, minuteHand), min(secondHand, pinion));
      handGlow += (0.009 + uHoverHand * 0.010) / (abs(min(hourHand, minuteHand)) + 0.014);
      if (hands < minD) {
        minD = hands;
        matId = 3.0;
      }

      // 5. Bending Neon Clock Gears (inside dial & pendulum chamber)
      float gearSpin = uClockMinutes * 0.35;
      float gearBend = uWarp * 1.4;
      float g1 = sdGear(p - vec3(-0.11, -0.25, 0.02), 0.19, 0.024, 12.0, gearSpin, gearBend);
      float g2 = sdGear(p - vec3(0.13, -0.44, -0.02), 0.15, 0.024, 10.0, -gearSpin * 1.2 + 0.3, gearBend);
      float g3 = sdGear(p - vec3(-0.08, -0.66, 0.03), 0.13, 0.020, 8.0, gearSpin * 1.5, gearBend);
      // Exposed dial-edge planetary gear
      float g4 = sdGear(p - vec3(0.24, 0.72, 0.14), 0.14, 0.018, 9.0, -gearSpin * 1.3, gearBend * 1.2);
      float gears = min(min(g1, g2), min(g3, g4));
      gearGlow += (0.007 + abs(uWarp) * 0.012) / (abs(gears) + 0.015);
      if (gears < minD) {
        minD = gears;
        matId = 4.0;
      }

      // 6. Swinging Neon Pendulum
      vec3 pendPivot = vec3(0.0, 0.02, 0.10);
      vec3 pendLocal = p - pendPivot;
      pendLocal.xy = rot(uPendulumAngle) * pendLocal.xy;
      float pendRod = sdCapsule(pendLocal, vec3(0.0, 0.0, 0.0), vec3(0.0, -0.78, 0.0), 0.011);
      float pendBob = sdCylinderZ(pendLocal - vec3(0.0, -0.79, 0.0), 0.105, 0.022);
      float pendRing = sdTorus(pendLocal - vec3(0.0, -0.79, 0.0), vec2(0.11, 0.012));
      float pend = min(pendRod, min(pendBob, pendRing));
      glowAcc += 0.006 / (abs(pendRing) + 0.016);
      if (pend < minD) {
        minD = pend;
        matId = 5.0;
      }

      // 7. Floating Temporal Vortex Rings around the Clock
      vec3 vp = rawP;
      float vAngle = uTime * 0.55 * (1.0 - 2.0 * uReverse) + warpAmt * 1.6;
      vp.xy = rot(vp.z * 0.18 + vAngle * 0.25) * vp.xy;
      float ringZ = mod(vp.z + uTime * (1.4 + abs(warpAmt) * 2.2) * (1.0 - 2.0 * uReverse), 2.4) - 1.2;
      vec3 vrp = vec3(vp.xy, ringZ);
      // Warped elliptical vortex ring
      float ringRad = 2.05 + 0.25 * sin(atan(vrp.y, vrp.x) * 3.0 + uTime * 1.8 + rawP.z);
      float vRing = abs(length(vrp.xy) - ringRad) - 0.016;
      vRing = max(vRing, abs(vrp.z) - 0.025);
      // Keep rings outside clock core
      vRing = max(vRing, -(radialDist - 1.25));
      glowAcc += (0.007 + abs(warpAmt) * 0.008) / (abs(vRing) + 0.024);

      if (vRing < minD) {
        minD = vRing;
        matId = 6.0;
      }

      return vec2(minD, matId);
    }

    vec3 calcNormal(vec3 p) {
      float g1, g2, g3;
      const vec2 e = vec2(0.0025, -0.0025);
      return normalize(
        e.xyy * mapScene(p + e.xyy, g1, g2, g3).x +
        e.yyx * mapScene(p + e.yyx, g1, g2, g3).x +
        e.yxy * mapScene(p + e.yxy, g1, g2, g3).x +
        e.xxx * mapScene(p + e.xxx, g1, g2, g3).x
      );
    }

    vec3 renderRay(vec2 uv, vec3 cPri, vec3 cSec, vec3 cBrass, vec3 cBg) {
      // Camera setup matching JS dial projection
      float aspect = uResolution.x / max(uResolution.y, 1.0);
      float fovAdjust = aspect < 0.85 ? 1.32 : 1.0;

      vec3 ro = vec3(0.0, 0.08, 4.45 * fovAdjust / uZoom);
      ro.xz = rot(uCamOrbit.x) * ro.xz;
      ro.yz = rot(uCamOrbit.y) * ro.yz;

      vec3 target = vec3(0.0, 0.04, 0.0);
      vec3 fwd = normalize(target - ro);
      vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
      vec3 up = cross(right, fwd);

      vec3 rd = normalize(fwd * 1.45 + right * uv.x + up * uv.y);

      // Background swirling temporal nebula & stars
      float starAng = atan(rd.y, rd.x) + length(rd.xy) * (1.8 + abs(uWarp) * 2.4);
      float tunnelFlow = uTime * (0.4 + abs(uWarp) * 1.5) * (1.0 - 2.0 * uReverse);
      float vortexRibbons = pow(0.5 + 0.5 * sin(starAng * 6.0 - tunnelFlow * 2.0), 4.0);
      float radialFade = smoothstep(0.05, 0.85, length(rd.xy));
      vec3 col = cBg + mix(cSec, cPri, vortexRibbons) * vortexRibbons * radialFade * 0.28;

      // Subtle starfield streaks
      vec2 starUv = vec2(atan(rd.y, rd.x) * 4.0, 1.2 / (length(rd.xy) + 0.15) + tunnelFlow * 0.6);
      vec2 starCell = floor(starUv * 7.0);
      vec2 starFrac = fract(starUv * 7.0) - 0.5;
      float starRnd = hash12(starCell);
      if (starRnd > 0.88) {
        float starPt = smoothstep(0.18, 0.0, length(starFrac));
        col += mix(cPri, vec3(1.0), 0.6) * starPt * radialFade * 0.85;
      }

      // Raymarch loop
      float t = 0.0;
      float hitMat = 0.0;
      bool hit = false;
      float totalGlow = 0.0;
      float totalGearGlow = 0.0;
      float totalHandGlow = 0.0;

      for (int i = 0; i < 68; i++) {
        vec3 p = ro + rd * t;
        float gAcc, gGear, gHand;
        vec2 res = mapScene(p, gAcc, gGear, gHand);
        totalGlow += gAcc * 0.032;
        totalGearGlow += gGear * 0.038;
        totalHandGlow += gHand * 0.042;

        if (res.x < 0.0022) {
          hit = true;
          hitMat = res.y;
          break;
        }
        t += res.x * 0.88;
        if (t > 16.0) break;
      }

      if (hit) {
        vec3 p = ro + rd * t;
        vec3 n = calcNormal(p);
        vec3 v = -rd;

        vec3 l1 = normalize(vec3(1.8, 2.5, 2.6));
        vec3 l2 = normalize(vec3(-2.4, -1.2, 1.4));
        float diff1 = max(dot(n, l1), 0.0);
        float diff2 = max(dot(n, l2), 0.0);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        vec3 h1 = normalize(l1 + v);
        float spec = pow(max(dot(n, h1), 0.0), 36.0);

        vec3 matCol = vec3(0.05);
        vec3 emissive = vec3(0.0);

        if (hitMat < 1.5) {
          // Dark Obsidian Wood Cabinet with subtle grain & neon edge fresnel
          float grain = 0.88 + 0.12 * sin(p.y * 42.0 + sin(p.x * 16.0) * 2.0);
          matCol = vec3(0.045, 0.05, 0.085) * grain;
          emissive = cSec * fres * 0.42;
        } else if (hitMat < 2.5) {
          // Brushed Neon-Lit Brass Trim
          matCol = cBrass * 0.52;
          emissive = cBrass * (spec * 0.85 + fres * 0.55);
        } else if (hitMat < 3.5) {
          // Luminous Dial Ticks & Clock Hands
          matCol = cPri;
          emissive = mix(cPri, vec3(1.0), 0.42) * (1.2 + uHoverHand * 0.45);
        } else if (hitMat < 4.5) {
          // Bending Neon Gears
          matCol = cSec;
          emissive = mix(cSec, cPri, 0.5 + 0.5 * sin(p.y * 6.0 + uTime * 3.0)) * 1.15;
        } else if (hitMat < 5.5) {
          // Swinging Pendulum
          matCol = cBrass;
          emissive = mix(cBrass, cPri, 0.35) * 1.05;
        } else {
          // Vortex Rings
          matCol = cPri;
          emissive = mix(cPri, cSec, 0.5) * 1.4;
        }

        vec3 lit = matCol * (0.24 + diff1 * 0.95 + diff2 * 0.45 * cSec) + vec3(spec * 0.45) + emissive;
        float fog = exp(-t * 0.055);
        col = mix(col, lit, fog);
      }

      // Add accumulated volumetric neon glow
      col += cPri * totalGlow * 0.55;
      col += mix(cSec, cPri, 0.4) * totalGearGlow * 0.65;
      col += mix(cBrass, cPri, 0.3) * totalHandGlow * 0.72;

      return col;
    }

    void main() {
      vec3 cPri, cSec, cBrass, cBg;
      getPalette(cPri, cSec, cBrass, cBg);

      vec2 baseUv = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);

      // Screen-space horizontal temporal glitch tear
      vec2 uv = baseUv;
      float glitchStrength = uGlitch + max(0.0, abs(uWarp) - 0.55) * 0.45;
      if (glitchStrength > 0.01) {
        float band = floor(vUv.y * 28.0 + uTime * 20.0);
        float tear = hash12(vec2(band, floor(uTime * 30.0)));
        if (tear > 0.84) {
          uv.x += (tear - 0.92) * 0.22 * glitchStrength;
        }
      }

      // Single-pass raymarch + prism chromatic dispersion shimmer during warp/glitch
      vec3 col = renderRay(uv, cPri, cSec, cBrass, cBg);
      float ca = abs(uWarp) * 0.16 + glitchStrength * 0.24;
      if (ca > 0.01) {
        float prism = sin(uv.y * 28.0 + uTime * 18.0);
        col.r += col.r * ca * (0.4 + 0.4 * prism);
        col.b += col.b * ca * (0.4 - 0.4 * prism);
      }

      // Subtle CRT temporal scanlines during high warp/glitch
      float scan = 1.0 - (0.08 * clamp(glitchStrength + abs(uWarp) * 0.4, 0.0, 1.0)) * (0.5 + 0.5 * sin(gl_FragCoord.y * 1.8));
      col *= scan;

      // ACES Filmic Tone Mapping
      col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
      col = pow(clamp(col, 0.0, 1.0), vec3(0.92));

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  function compileShader(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('Shader compile error:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  const vs = compileShader(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);

  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error('Program link error:', gl.getProgramInfoLog(prog));
    return;
  }
  gl.useProgram(prog);

  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPosLoc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPosLoc);
  gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);

  const U = {};
  [
    'uResolution', 'uTime', 'uClockMinutes', 'uHourAngle', 'uMinuteAngle',
    'uSecondAngle', 'uPendulumAngle', 'uWarp', 'uGlitch', 'uReverse',
    'uCamOrbit', 'uZoom', 'uTheme', 'uSingularity', 'uHoverHand'
  ].forEach((name) => {
    U[name] = gl.getUniformLocation(prog, name);
  });

  // =========================================================================
  // 2. Procedural Web Audio: Vortex Drone, Escapement Ticks & Echo Chimes
  // =========================================================================
  class TemporalAudio {
    constructor() {
      this.ctx = null;
      this.enabled = false;
      this.droneEnabled = true;
      this.master = null;
      this.delayIn = null;
      this.droneGain = null;
      this.droneOsc1 = null;
      this.droneOsc2 = null;
      this.droneFilter = null;
      this.noiseBuffer = null;
    }

    init() {
      if (this.ctx) return;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.master = this.ctx.createGain();
      this.master.gain.value = 0.0;
      this.master.connect(this.ctx.destination);

      // Stereo-style echoing spacetime delay bus
      this.delayIn = this.ctx.createGain();
      this.delayIn.gain.value = 0.7;

      const d1 = this.ctx.createDelay(2.0);
      d1.delayTime.value = 0.36;
      const d2 = this.ctx.createDelay(2.0);
      d2.delayTime.value = 0.54;

      const fb1 = this.ctx.createGain();
      fb1.gain.value = 0.46;
      const fb2 = this.ctx.createGain();
      fb2.gain.value = 0.42;

      const damp = this.ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 2600;

      this.delayIn.connect(this.master);
      this.delayIn.connect(d1);
      d1.connect(damp);
      damp.connect(d2);
      d2.connect(fb1);
      fb1.connect(d1);
      d2.connect(fb2);
      fb2.connect(this.master);
      d1.connect(this.master);

      // Pre-build noise buffer for ticks & glitch sweeps
      const sr = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, sr * 1.5, sr);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Ambient Temporal Drone
      this.droneFilter = this.ctx.createBiquadFilter();
      this.droneFilter.type = 'lowpass';
      this.droneFilter.frequency.value = 240;
      this.droneFilter.Q.value = 3.2;

      this.droneGain = this.ctx.createGain();
      this.droneGain.gain.value = 0.14;

      this.droneOsc1 = this.ctx.createOscillator();
      this.droneOsc1.type = 'sawtooth';
      this.droneOsc1.frequency.value = 55; // A1

      this.droneOsc2 = this.ctx.createOscillator();
      this.droneOsc2.type = 'triangle';
      this.droneOsc2.frequency.value = 82.41; // E2

      this.droneOsc1.connect(this.droneFilter);
      this.droneOsc2.connect(this.droneFilter);
      this.droneFilter.connect(this.droneGain);
      this.droneGain.connect(this.master);

      this.droneOsc1.start();
      this.droneOsc2.start();
    }

    ensureStarted() {
      this.init();
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      if (!this.enabled) {
        this.enabled = true;
        this.master.gain.setTargetAtTime(0.65, this.ctx.currentTime, 0.08);
        updateAudioIcon(true);
      }
      return true;
    }

    toggleMute() {
      if (!this.ctx) {
        return this.ensureStarted();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      this.enabled = !this.enabled;
      this.master.gain.setTargetAtTime(this.enabled ? 0.65 : 0.0, this.ctx.currentTime, 0.06);
      updateAudioIcon(this.enabled);
      return this.enabled;
    }

    toggleDrone() {
      this.droneEnabled = !this.droneEnabled;
      if (this.ctx && this.droneGain) {
        this.droneGain.gain.setTargetAtTime(this.droneEnabled ? 0.14 : 0.0, this.ctx.currentTime, 0.12);
      }
      return this.droneEnabled;
    }

    updateDrone(warp, reverse) {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      const w = Math.min(1.5, Math.abs(warp));
      const base = reverse ? 49.0 : 55.0; // G1 vs A1
      this.droneOsc1.frequency.setTargetAtTime(base * (1 + w * 0.25), now, 0.08);
      this.droneOsc2.frequency.setTargetAtTime(base * 1.498 * (1 - w * 0.08), now, 0.08);
      this.droneFilter.frequency.setTargetAtTime(190 + w * 950, now, 0.08);
    }

    playTick(isTock, warp = 0) {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = (isTock ? 1850 : 2450) + Math.min(1600, Math.abs(warp) * 900);
      bp.Q.value = 6.0;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.exponentialRampToValueAtTime(0.16, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.045);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.master);

      src.start(now);
      src.stop(now + 0.06);
    }

    playTimeChime(noteIndex = 0, intensity = 1.0) {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;
      // Futuristic Lydian-quartal clock chime scale (Hz)
      const scale = [220.0, 277.18, 329.63, 415.30, 493.88, 554.37, 659.25, 830.61];
      const freq = scale[((noteIndex % scale.length) + scale.length) % scale.length];

      // Carrier + FM Bell modulator
      const car = this.ctx.createOscillator();
      const mod = this.ctx.createOscillator();
      const modGain = this.ctx.createGain();
      const env = this.ctx.createGain();

      car.type = 'sine';
      car.frequency.setValueAtTime(freq, now);

      mod.type = 'triangle';
      mod.frequency.setValueAtTime(freq * 2.414, now); // Inharmonic clock bell ratio
      modGain.gain.setValueAtTime(freq * 1.4 * intensity, now);
      modGain.gain.exponentialRampToValueAtTime(1.0, now + 0.9);

      const amp = Math.min(0.28, 0.18 * intensity);
      env.gain.setValueAtTime(0.001, now);
      env.gain.exponentialRampToValueAtTime(amp, now + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0008, now + 2.4);

      mod.connect(modGain);
      modGain.connect(car.frequency);
      car.connect(env);
      env.connect(this.delayIn);

      car.start(now);
      mod.start(now);
      car.stop(now + 2.5);
      mod.stop(now + 2.5);
    }

    playGlitchBurst() {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime;

      // Sub drop
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(140, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.45);
      subGain.gain.setValueAtTime(0.32, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      sub.connect(subGain);
      subGain.connect(this.master);
      sub.start(now);
      sub.stop(now + 0.52);

      // Filtered time-tear sweep
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 4.5;
      bp.frequency.setValueAtTime(3200, now);
      bp.frequency.exponentialRampToValueAtTime(280, now + 0.38);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.delayIn);
      src.start(now);
      src.stop(now + 0.44);

      // Cascading futuristic chimes
      [0, 2, 4, 7].forEach((n, idx) => {
        setTimeout(() => this.playTimeChime(n, 0.85), idx * 90);
      });
    }
  }

  const audio = new TemporalAudio();

  // =========================================================================
  // 3. Temporal State, Physics & Dial Projection
  // =========================================================================
  const nowDate = new Date();
  const baseMinutes = nowDate.getHours() * 60 + nowDate.getMinutes() + nowDate.getSeconds() / 60;

  const state = {
    time: 0,
    clockMinutes: baseMinutes,      // Continuous minutes (controls hands & year drift)
    minuteVelocity: 0,              // Angular manipulation velocity
    warp: 0,                        // Visual spacetime warp [-1.5 .. 1.5]
    glitch: 0,                      // Temporary glitch tear [0 .. 1]
    reverse: false,
    theme: 0,
    singularity: 0,
    eggClicks: 0,
    camOrbit: { x: 0, y: 0 },
    targetOrbit: { x: 0, y: 0 },
    zoom: 1.0,
    draggingMode: null,             // 'minute' | 'hour' | 'orbit' | null
    dragLastAngle: 0,
    dragLastX: 0,
    dragLastY: 0,
    hoverHand: 0,
    lastTickSec: -1,
    lastQuarterChime: Math.floor(baseMinutes / 15),
    hudHidden: false,
    hintDismissed: false
  };

  // Compute approximate 2D screen coordinates of the 3D clock dial center & radius
  // matching the GLSL camera math so grabbing clock hands feels physically exact.
  function getDialScreenGeometry() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const minRes = Math.min(w, h);
    const aspect = w / Math.max(h, 1);
    const fovAdjust = aspect < 0.85 ? 1.32 : 1.0;

    // Camera position rotated by camOrbit
    const baseZ = (4.45 * fovAdjust) / state.zoom;
    let roX = 0;
    let roY = 0.08;
    let roZ = baseZ;

    // rot(uCamOrbit.x) on xz (matching GLSL mat2(c, -s, s, c))
    const cx = Math.cos(state.camOrbit.x);
    const sx = Math.sin(state.camOrbit.x);
    const rx1 = cx * roX + sx * roZ;
    const rz1 = -sx * roX + cx * roZ;
    roX = rx1;
    roZ = rz1;

    // rot(uCamOrbit.y) on yz (matching GLSL mat2(c, -s, s, c))
    const cy = Math.cos(state.camOrbit.y);
    const sy = Math.sin(state.camOrbit.y);
    const ry2 = cy * roY + sy * roZ;
    const rz2 = -sy * roY + cy * roZ;
    roY = ry2;
    roZ = rz2;

    // Camera basis
    const tx = 0 - roX, ty = 0.04 - roY, tz = 0 - roZ;
    const tLen = Math.hypot(tx, ty, tz);
    const fx = tx / tLen, fy = ty / tLen, fz = tz / tLen;

    // right = normalize(cross(fwd, (0,1,0))) = (-fz, 0, fx)
    let rX = -fz, rY = 0, rZ = fx;
    const rLen = Math.hypot(rX, rY, rZ);
    rX /= rLen; rY /= rLen; rZ /= rLen;

    // up = cross(right, fwd)
    const uX = rY * fz - rZ * fy;
    const uY = rZ * fx - rX * fz;
    const uZ = rX * fy - rY * fx;

    // Dial center in 3D: (0, 0.54 + hover, 0.22)
    const hoverY = Math.sin(state.time * 1.15) * 0.055;
    const px = 0 - roX;
    const py = (0.54 + hoverY) - roY;
    const pz = 0.22 - roZ;

    const zCam = px * fx + py * fy + pz * fz;
    const xCam = px * rX + py * rY + pz * rZ;
    const yCam = px * uX + py * uY + pz * uZ;

    // In GLSL: rd = normalize(fwd * 1.45 + right * uv.x + up * uv.y)
    const scale = 1.45 / Math.max(zCam, 0.1);
    const uvX = xCam * scale;
    const uvY = yCam * scale;

    const screenX = w * 0.5 + uvX * minRes;
    const screenY = h * 0.5 - uvY * minRes;
    const dialRadiusPx = 0.38 * scale * minRes;

    return { screenX, screenY, dialRadiusPx };
  }

  // =========================================================================
  // 4. UI Elements & Formatting
  // =========================================================================
  const elEpoch = document.getElementById('tele-epoch');
  const elWarp = document.getElementById('tele-warp');
  const elState = document.getElementById('tele-state');
  const elReticle = document.getElementById('dial-reticle');
  const elReticleLabel = document.getElementById('reticle-label');
  const elHint = document.getElementById('gesture-hint');
  const elToast = document.getElementById('chronos-toast');
  const elAudioIcon = document.getElementById('audio-icon');
  const btnAudio = document.getElementById('btn-audio');
  const btnDrone = document.getElementById('btn-drone');
  const btnReverse = document.getElementById('btn-reverse');
  const btnHud = document.getElementById('btn-hud');
  const btnHudRestore = document.getElementById('btn-hud-restore');
  const hudTop = document.getElementById('hud-top');
  const hudBottom = document.getElementById('hud-bottom');

  let toastTimer = null;
  function showToast(msg) {
    elToast.textContent = msg;
    elToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.remove('show'), 2600);
  }

  function updateAudioIcon(on) {
    elAudioIcon.textContent = on ? '🔊' : '🔇';
    btnAudio.classList.toggle('active', on);
  }

  function dismissHint() {
    if (!state.hintDismissed) {
      state.hintDismissed = true;
      elHint.classList.add('fade-out');
    }
  }

  function formatEpoch(totalMinutes) {
    // Anchor 2026 at today's baseMinutes; every 60 minutes spun shifts ~1.5 years!
    const deltaHours = (totalMinutes - baseMinutes) / 60;
    const rawYear = Math.round(2026 + deltaHours * 2.5);
    const yearStr = rawYear <= 0 ? `${Math.abs(rawYear) + 1} BC` : `${rawYear} AD`;

    const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
    const hh = String(Math.floor(wrapped / 60)).padStart(2, '0');
    const mm = String(Math.floor(wrapped % 60)).padStart(2, '0');
    return `${yearStr} • ${hh}:${mm}`;
  }

  function updateTelemetry() {
    elEpoch.textContent = formatEpoch(state.clockMinutes);
    const mult = (state.reverse ? -1 : 1) + state.minuteVelocity * 42;
    const absM = Math.abs(mult);
    elWarp.textContent = absM >= 100 ? `${mult.toFixed(0)}×` : `${mult.toFixed(2)}×`;

    if (state.singularity > 0.5) {
      elState.textContent = 'OMEGA';
      elState.style.color = '#fde047';
    } else if (Math.abs(state.warp) > 0.65 || state.glitch > 0.25) {
      elState.textContent = 'PARADOX';
      elState.style.color = '#f472b6';
    } else if (state.reverse) {
      elState.textContent = 'INVERTED';
      elState.style.color = '#67e8f9';
    } else {
      elState.textContent = 'STABLE';
      elState.style.color = '#e0f2fe';
    }
  }

  // =========================================================================
  // 5. Pointer & Touch Interaction (Direct Clock Hand Pulling + Vortex Orbit)
  // =========================================================================
  function getPointerAngle(x, y, geo) {
    // 0 at 12 o'clock, increasing clockwise
    return Math.atan2(x - geo.screenX, -(y - geo.screenY));
  }

  function angleDelta(newA, oldA) {
    let d = newA - oldA;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function onPointerDown(e) {
    audio.ensureStarted();
    dismissHint();

    const geo = getDialScreenGeometry();
    const dx = e.clientX - geo.screenX;
    const dy = e.clientY - geo.screenY;
    const dist = Math.hypot(dx, dy);

    state.dragLastX = e.clientX;
    state.dragLastY = e.clientY;

    if (dist <= geo.dialRadiusPx * 1.28) {
      state.draggingMode = dist < geo.dialRadiusPx * 0.52 ? 'hour' : 'minute';
      state.dragLastAngle = getPointerAngle(e.clientX, e.clientY, geo);
      canvas.classList.add('grabbing');
      elReticleLabel.textContent =
        state.draggingMode === 'hour' ? 'WARPING ERAS (HOUR)' : 'BENDING TIME (MINUTE)';
      elReticle.classList.add('visible');
      audio.playTimeChime(state.draggingMode === 'hour' ? 1 : 4, 0.7);
    } else {
      state.draggingMode = 'orbit';
      canvas.classList.add('grabbing');
    }

    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
  }

  function onPointerMove(e) {
    const geo = getDialScreenGeometry();
    const dx = e.clientX - geo.screenX;
    const dy = e.clientY - geo.screenY;
    const dist = Math.hypot(dx, dy);

    // Position subtle dial reticle
    elReticle.style.left = `${geo.screenX}px`;
    elReticle.style.top = `${geo.screenY}px`;
    elReticle.style.width = `${geo.dialRadiusPx * 2.15}px`;
    elReticle.style.height = `${geo.dialRadiusPx * 2.15}px`;

    if (!state.draggingMode) {
      const overDial = dist <= geo.dialRadiusPx * 1.22;
      state.hoverHand += ((overDial ? 1 : 0) - state.hoverHand) * 0.3;
      canvas.classList.toggle('hand-hover', overDial);
      elReticle.classList.toggle('visible', overDial);
      if (overDial) {
        elReticleLabel.textContent = dist < geo.dialRadiusPx * 0.52 ? 'PULL HOUR HAND' : 'PULL MINUTE HAND';
      }
      // Subtle ambient cursor parallax
      const nx = (e.clientX / window.innerWidth - 0.5) * 0.16;
      const ny = (e.clientY / window.innerHeight - 0.5) * 0.10;
      state.targetOrbit.x = nx;
      state.targetOrbit.y = ny;
      return;
    }

    if (state.draggingMode === 'minute' || state.draggingMode === 'hour') {
      const ang = getPointerAngle(e.clientX, e.clientY, geo);
      const dAng = angleDelta(ang, state.dragLastAngle);
      state.dragLastAngle = ang;

      // Minute hand: 1 full turn = 60 min; Hour hand: 1 full turn = 720 min
      const minutesPerRad = (state.draggingMode === 'hour' ? 720 : 60) / (Math.PI * 2);
      const dMinutes = dAng * minutesPerRad;

      state.clockMinutes += dMinutes;
      state.minuteVelocity = Math.max(-18, Math.min(18, dMinutes * 0.75));
      state.warp = Math.max(-1.45, Math.min(1.45, state.warp + dAng * 0.85));
      state.glitch = Math.min(1.0, state.glitch + Math.abs(dAng) * 0.55);
      state.hoverHand = 1.0;

      // Quarter-hour echoing chimes while pulling hands
      const q = Math.floor(state.clockMinutes / 15);
      if (q !== state.lastQuarterChime) {
        state.lastQuarterChime = q;
        audio.playTimeChime(q, 0.95);
      }
    } else if (state.draggingMode === 'orbit') {
      const mx = e.clientX - state.dragLastX;
      const my = e.clientY - state.dragLastY;
      state.dragLastX = e.clientX;
      state.dragLastY = e.clientY;
      state.targetOrbit.x = Math.max(-0.85, Math.min(0.85, state.targetOrbit.x + mx * 0.0045));
      state.targetOrbit.y = Math.max(-0.45, Math.min(0.45, state.targetOrbit.y + my * 0.0045));
    }
  }

  function onPointerUp(e) {
    state.draggingMode = null;
    canvas.classList.remove('grabbing');
    elReticle.classList.remove('visible');
    if (canvas.releasePointerCapture) {
      try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    audio.ensureStarted();
    dismissHint();
    state.zoom = Math.max(0.72, Math.min(1.55, state.zoom - e.deltaY * 0.0008));
  }, { passive: false });

  // =========================================================================
  // 6. Controls, Themes, Keyboard Shortcuts & Easter Egg
  // =========================================================================
  const themePills = document.querySelectorAll('.dock-pill[data-theme]');
  function setTheme(idx) {
    state.theme = idx;
    themePills.forEach((b) => b.classList.toggle('active', Number(b.dataset.theme) === idx));
    audio.playTimeChime(idx + 2, 0.75);
  }
  themePills.forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.ensureStarted();
      setTheme(Number(btn.dataset.theme));
    });
  });

  function toggleReverse() {
    audio.ensureStarted();
    state.reverse = !state.reverse;
    btnReverse.classList.toggle('active', state.reverse);
    state.glitch = Math.min(1.0, state.glitch + 0.6);
    audio.playGlitchBurst();
    showToast(state.reverse ? '↺ ENTROPY INVERTED — TIME FLOWS BACKWARD' : '↻ NORMAL TIMELINE RESTORED');
  }
  btnReverse.addEventListener('click', toggleReverse);

  function triggerTemporalLeap() {
    audio.ensureStarted();
    dismissHint();
    const jump = (Math.random() > 0.5 ? 1 : -1) * (180 + Math.random() * 1440);
    state.minuteVelocity = jump > 0 ? 11.5 : -11.5;
    state.warp = jump > 0 ? 1.25 : -1.25;
    state.glitch = 1.0;
    audio.playGlitchBurst();
    showToast('⚡ TEMPORAL RIFT TRIGGERED');
  }
  document.getElementById('btn-leap').addEventListener('click', triggerTemporalLeap);

  function resetToPresent() {
    audio.ensureStarted();
    const d = new Date();
    state.clockMinutes = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
    state.minuteVelocity = 0;
    state.warp = 0;
    state.glitch = 0.45;
    state.reverse = false;
    state.singularity = 0;
    state.targetOrbit = { x: 0, y: 0 };
    state.zoom = 1.0;
    btnReverse.classList.remove('active');
    audio.playTimeChime(0, 0.9);
    audio.playTimeChime(4, 0.9);
    showToast('⌖ ANCHORED TO PRESENT ERA');
  }
  document.getElementById('btn-now').addEventListener('click', resetToPresent);

  btnAudio.addEventListener('click', () => audio.toggleMute());
  btnDrone.addEventListener('click', () => {
    audio.ensureStarted();
    const on = audio.toggleDrone();
    btnDrone.classList.toggle('active', on);
  });

  function toggleHud() {
    state.hudHidden = !state.hudHidden;
    hudTop.classList.toggle('hidden', state.hudHidden);
    hudBottom.classList.toggle('hidden', state.hudHidden);
    btnHudRestore.classList.toggle('visible', state.hudHidden);
  }
  btnHud.addEventListener('click', toggleHud);
  btnHudRestore.addEventListener('click', toggleHud);

  document.getElementById('btn-fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  // Easter Egg: Click Chronos Core 5x for Omega Singularity Mode
  document.getElementById('chronos-egg').addEventListener('click', () => {
    audio.ensureStarted();
    state.eggClicks++;
    audio.playTimeChime(state.eggClicks, 0.7);
    if (state.eggClicks >= 5) {
      state.eggClicks = 0;
      state.singularity = state.singularity > 0.5 ? 0 : 1;
      state.glitch = 1.0;
      state.warp = state.singularity ? 1.35 : 0;
      audio.playGlitchBurst();
      showToast(
        state.singularity
          ? '✦ OMEGA SINGULARITY ACTIVATED — ALL TIMELINES CONVERGE'
          : '✦ TIMELINE STABILIZED'
      );
    } else if (state.eggClicks === 3) {
      showToast(`⏳ Chronos Core Resonance (${state.eggClicks}/5)...`);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    if (k === 'm') {
      audio.toggleMute();
    } else if (k === 'd') {
      audio.ensureStarted();
      btnDrone.classList.toggle('active', audio.toggleDrone());
    } else if (k === 'h') {
      toggleHud();
    } else if (k === 'f') {
      document.getElementById('btn-fullscreen').click();
    } else if (k === ' ') {
      e.preventDefault();
      toggleReverse();
    } else if (k === 'g') {
      triggerTemporalLeap();
    } else if (k === 'n') {
      resetToPresent();
    } else if (k === 'q') {
      setTheme(0);
    } else if (k === 'w') {
      setTheme(1);
    } else if (k === 'e') {
      setTheme(2);
    } else if (k === 'r') {
      setTheme(3);
    } else if (k >= '1' && k <= '8') {
      audio.ensureStarted();
      audio.playTimeChime(Number(k) - 1, 1.0);
      state.glitch = Math.min(1.0, state.glitch + 0.18);
    }
  });

  // =========================================================================
  // 7. Resize & Main Render Loop
  // =========================================================================
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }
  window.addEventListener('resize', resize);
  resize();

  let lastTs = performance.now();
  function frame(ts) {
    const dt = Math.min(0.05, (ts - lastTs) * 0.001);
    lastTs = ts;
    state.time += dt;

    // Advance clock time (real-time + inertia velocity)
    const dir = state.reverse ? -1 : 1;
    if (!state.draggingMode) {
      state.clockMinutes += (dt / 60) * dir + state.minuteVelocity * dt * 12;
      state.minuteVelocity *= Math.pow(0.08, dt);
      if (Math.abs(state.minuteVelocity) < 0.001) state.minuteVelocity = 0;

      // Decay spacetime warp & glitch naturally unless in Singularity
      const restWarp = state.singularity > 0.5 ? Math.sin(state.time * 1.4) * 0.55 : (state.reverse ? -0.18 : 0.0);
      state.warp += (restWarp - state.warp) * Math.min(1, dt * 2.8);
      state.glitch *= Math.pow(0.03, dt);
      if (state.glitch < 0.002) state.glitch = 0;
      state.hoverHand *= Math.pow(0.02, dt);
    }

    // Smooth camera orbit
    state.camOrbit.x += (state.targetOrbit.x - state.camOrbit.x) * Math.min(1, dt * 6.5);
    state.camOrbit.y += (state.targetOrbit.y - state.camOrbit.y) * Math.min(1, dt * 6.5);

    // Escapement tick-tock audio on each second boundary
    const secIdx = Math.floor(state.clockMinutes * 60);
    if (secIdx !== state.lastTickSec) {
      state.lastTickSec = secIdx;
      audio.playTick(secIdx % 2 === 0, state.warp);
    }
    audio.updateDrone(state.warp, state.reverse);

    // Hand angles (0 = 12 o'clock, clockwise positive)
    const minuteAngle = ((state.clockMinutes % 60) / 60) * Math.PI * 2;
    const hourAngle = (((state.clockMinutes / 60) % 12) / 12) * Math.PI * 2;
    const secondAngle = (((state.clockMinutes * 60) % 60) / 60) * Math.PI * 2;
    const pendulumAngle = Math.sin(state.clockMinutes * Math.PI * 2 * 30) * 0.24;

    // Upload uniforms
    gl.uniform2f(U.uResolution, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, state.time);
    gl.uniform1f(U.uClockMinutes, state.clockMinutes);
    gl.uniform1f(U.uHourAngle, hourAngle);
    gl.uniform1f(U.uMinuteAngle, minuteAngle);
    gl.uniform1f(U.uSecondAngle, secondAngle);
    gl.uniform1f(U.uPendulumAngle, pendulumAngle);
    gl.uniform1f(U.uWarp, state.warp);
    gl.uniform1f(U.uGlitch, state.glitch);
    gl.uniform1f(U.uReverse, state.reverse ? 1.0 : 0.0);
    gl.uniform2f(U.uCamOrbit, state.camOrbit.x, state.camOrbit.y);
    gl.uniform1f(U.uZoom, state.zoom);
    gl.uniform1f(U.uTheme, state.theme);
    gl.uniform1f(U.uSingularity, state.singularity);
    gl.uniform1f(U.uHoverHand, state.hoverHand);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    updateTelemetry();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
