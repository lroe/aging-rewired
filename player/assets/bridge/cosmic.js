/* Ported from spacewold/code.html — the wormhole / leviathan cosmic window.
   The engine is time-driven and copies its internal 1200x680 canvas to the visible one. */
window.Cosmic = (() => {
      const Engine = (() => {
        const CW = 1200;
        const CH = 680;
        const canvas = document.createElement('canvas');
        canvas.width = CW;
        canvas.height = CH;
        const ctx = canvas.getContext('2d');

        // Pre-render soft nebula cloud sprites for 60fps performance
        function makeNebulaSprite(c1, c2) {
          const s = document.createElement('canvas');
          s.width = 256;
          s.height = 256;
          const c = s.getContext('2d');
          const g = c.createRadialGradient(128, 128, 6, 128, 128, 128);
          g.addColorStop(0, c1);
          g.addColorStop(0.45, c2);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = g;
          c.fillRect(0, 0, 256, 256);
          return s;
        }

        const nebulaSprites = [
          makeNebulaSprite('rgba(109, 40, 217, 0.24)', 'rgba(76, 29, 149, 0.08)'),   // Astral Violet
          makeNebulaSprite('rgba(192, 38, 211, 0.20)', 'rgba(112, 26, 117, 0.06)'),   // Cosmic Magenta
          makeNebulaSprite('rgba(6, 182, 212, 0.22)', 'rgba(14, 116, 144, 0.07)'),    // Bioluminescent Cyan
          makeNebulaSprite('rgba(74, 222, 128, 0.15)', 'rgba(21, 128, 61, 0.04)')     // Emerald Aurora
        ];

        const starGlowSprite = makeNebulaSprite('rgba(190, 250, 255, 0.85)', 'rgba(80, 210, 255, 0.22)');
        const emeraldGlowSprite = makeNebulaSprite('rgba(165, 255, 190, 0.85)', 'rgba(60, 230, 140, 0.22)');

        // Background distant starfield
        const bgStars = Array.from({ length: 520 }, () => {
          const colors = ['#ffffff', '#dbeafe', '#e9d5ff', '#cffafe', '#fef3c7'];
          return {
            x: Math.random() * CW,
            y: Math.random() * CH,
            size: 0.7 + Math.random() * 1.6,
            speed: 2 + Math.random() * 7,
            alpha: 0.25 + Math.random() * 0.75,
            twinkle: 1.2 + Math.random() * 3.5,
            phase: Math.random() * Math.PI * 2,
            color: colors[Math.floor(Math.random() * colors.length)]
          };
        });

        // Ambient drifting nebulae
        const ambientNebulae = Array.from({ length: 14 }, (_, i) => ({
          x: Math.random() * CW,
          y: Math.random() * CH,
          rx: 220 + Math.random() * 260,
          ry: 130 + Math.random() * 180,
          vx: -4 - Math.random() * 6,
          vy: (Math.random() - 0.5) * 3,
          rot: Math.random() * Math.PI * 2,
          sprite: nebulaSprites[i % nebulaSprites.length],
          alpha: 0.45 + Math.random() * 0.4
        }));

        // Wake nebulae that swirl around the creature's body
        const wakeNebulae = Array.from({ length: 34 }, (_, i) => ({
          x: -300,
          y: CH * 0.5,
          vx: 0,
          vy: 0,
          size: 90 + Math.random() * 130,
          life: Math.random(),
          maxLife: 4 + Math.random() * 4,
          sprite: nebulaSprites[i % nebulaSprites.length],
          active: false
        }));

        // Body half-width profile for the enormous cosmic leviathan (u in 0..1)
        function bodyHalfWidth(u) {
          if (u < 0.08) {
            return 16 + Math.sin((u / 0.08) * (Math.PI * 0.5)) * 78;
          }
          if (u < 0.20) {
            // Broad cosmic brow -> torso
            return 94 + Math.sin(((u - 0.08) / 0.12) * Math.PI * 0.5) * 36;
          }
          if (u < 0.44) {
            // Sweeping manta/leviathan pectoral wings
            const wt = (u - 0.20) / 0.24;
            return 130 + Math.sin(wt * Math.PI) * 125;
          }
          if (u < 0.85) {
            // Long graceful tapering body
            const tt = (u - 0.44) / 0.41;
            return 126 * Math.pow(1 - tt, 1.35) + 14;
          }
          // Caudal fin flare at tail tip
          const ft = (u - 0.85) / 0.15;
          return 14 + Math.sin(ft * Math.PI) * 52 * (1 - ft * 0.35);
        }

        // Generate 3,200 tiny stars forming the leviathan's body & pulsing patterns
        const LEVIATHAN_STAR_COUNT = 3200;
        const leviathanStars = [];
        const starPalette = ['#f8fafc', '#e0f2fe', '#c7d2fe', '#a5f3fc', '#f5d0fe', '#bbf7d0'];

        for (let i = 0; i < LEVIATHAN_STAR_COUNT; i++) {
          // Bias slightly more stars toward torso/wings for lush density
          const u = Math.pow(Math.random(), 0.92);
          const isEdge = Math.random() < 0.24;
          const vRaw = isEdge
            ? (Math.random() < 0.5 ? -1 : 1) * (0.78 + Math.random() * 0.24)
            : (Math.random() * 2 - 1) * Math.pow(Math.random(), 0.45);
          const z = (Math.random() * 2 - 1) * Math.sqrt(Math.max(0, 1 - vRaw * vRaw * 0.7));

          // Classify star into glowing pattern groups
          // 1 = spine/chakra nodes, 2 = ribbed chevron bands, 3 = luminous wing edges
          let pattern = 0;
          if (Math.abs(vRaw) < 0.16 && u < 0.88) {
            pattern = 1;
          } else if (isEdge && u > 0.12 && u < 0.92) {
            pattern = 3;
          } else if (Math.abs(Math.sin(u * 26 - Math.abs(vRaw) * 4.5)) > 0.86) {
            pattern = 2;
          }

          leviathanStars.push({
            u,
            v: vRaw,
            z,
            size: pattern ? (1.1 + Math.random() * 1.4) : (0.75 + Math.random() * 1.35),
            phase: Math.random() * Math.PI * 2,
            color: starPalette[Math.floor(Math.random() * starPalette.length)],
            pattern,
            bright: Math.random() < 0.085
          });
        }

        // Key constellation anchor points along spine & wings
        const constellationAnchors = [
          { u: 0.05, v: 0 }, { u: 0.14, v: -0.38 }, { u: 0.14, v: 0.38 },
          { u: 0.24, v: 0 }, { u: 0.32, v: -0.82 }, { u: 0.32, v: 0.82 },
          { u: 0.42, v: 0 }, { u: 0.58, v: -0.25 }, { u: 0.58, v: 0.25 },
          { u: 0.75, v: 0 }, { u: 0.92, v: 0 }
        ];
        const constellationLinks = [
          [0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5],
          [1, 4], [2, 5], [4, 6], [5, 6], [3, 6], [6, 7],
          [6, 8], [7, 9], [8, 9], [9, 10]
        ];

        // Spine trail history for smooth serpentine swimming
        const SPINE_SEGMENTS = 42;
        const LEVIATHAN_LENGTH = 1360;
        const SEG_LEN = LEVIATHAN_LENGTH / (SPINE_SEGMENTS - 1);
        const PATH_HIST_LEN = 320;
        const pathHistory = [];

        // Initialize path smoothly entering from left
        let headX = -120;
        let headY = CH * 0.52;
        let heading = -0.06;
        let swimTime = 0;

        for (let i = 0; i < PATH_HIST_LEN; i++) {
          pathHistory.push({ x: headX - i * 8, y: headY });
        }

        // Smaller cosmic creatures following the leviathan
        const followers = Array.from({ length: 10 }, (_, idx) => {
          const stars = Array.from({ length: 56 }, () => {
            const u = Math.random();
            const v = (Math.random() * 2 - 1) * (1 - u * 0.65);
            return {
              u,
              v,
              size: 0.7 + Math.random() * 1.1,
              phase: Math.random() * Math.PI * 2,
              isCore: Math.abs(v) < 0.28 && u < 0.6
            };
          });
          return {
            x: headX - 250 - idx * 65,
            y: headY + (Math.random() - 0.5) * 260,
            vx: 45,
            vy: 0,
            scale: 0.55 + Math.random() * 0.55,
            offsetU: 0.28 + (idx / 10) * 0.72,
            lateral: (idx % 2 === 0 ? 1 : -1) * (95 + Math.random() * 170),
            bobPhase: Math.random() * Math.PI * 2,
            hue: idx % 2 === 0 ? '#67e8f9' : '#d8b4fe',
            stars,
            trail: Array.from({ length: 12 }, () => ({ x: -300, y: CH * 0.5 })),
            absorbed: false
          };
        });

        // Wormhole state machine
        let whState = 'swimming'; // 'swimming' | 'opening' | 'entering' | 'closing' | 'void' | 'emerging'
        let whTimer = 0;
        let whCooldown = 26; // First wormhole appears ~26s after start (or press W / button)
        let whX = CW * 0.78;
        let whY = CH * 0.44;
        let whRadius = 0;
        let whTargetRadius = 155;
        let whSpin = 0;
        let headEntered = false;
        let enterProgress = 0; // 0..1 how much of creature is absorbed

        function triggerWormhole() {
          if (whState !== 'swimming') return;
          whState = 'opening';
          whTimer = 0;
          // Place wormhole ahead of the leviathan inside the visible window
          const aheadX = Math.max(CW * 0.25, Math.min(CW * 0.84, headX + Math.cos(heading) * 290));
          const aheadY = Math.max(CH * 0.22, Math.min(CH * 0.78, headY + Math.sin(heading) * 220));
          whX = aheadX;
          whY = aheadY;
          whRadius = 0;
          headEntered = false;
          enterProgress = 0;
        }

        function sampleSpine() {
          const spine = [];
          let histIdx = 0;
          let accum = 0;
          spine.push({ x: pathHistory[0].x, y: pathHistory[0].y });

          for (let s = 1; s < SPINE_SEGMENTS; s++) {
            const targetDist = s * SEG_LEN;
            while (histIdx < pathHistory.length - 2) {
              const p0 = pathHistory[histIdx];
              const p1 = pathHistory[histIdx + 1];
              const dx = p1.x - p0.x;
              const dy = p1.y - p0.y;
              const d = Math.hypot(dx, dy) || 0.001;
              if (accum + d >= targetDist) {
                const t = (targetDist - accum) / d;
                spine.push({ x: p0.x + dx * t, y: p0.y + dy * t });
                break;
              }
              accum += d;
              histIdx++;
            }
            if (spine.length <= s) {
              const last = pathHistory[pathHistory.length - 1];
              spine.push({ x: last.x, y: last.y });
            }
          }

          // Compute tangents, normals, and gentle swimming undulation
          for (let s = 0; s < spine.length; s++) {
            const prev = spine[Math.max(0, s - 1)];
            const next = spine[Math.min(spine.length - 1, s + 1)];
            const tx = next.x - prev.x;
            const ty = next.y - prev.y;
            const len = Math.hypot(tx, ty) || 1;
            const nx = -ty / len;
            const ny = tx / len;
            const u = s / (spine.length - 1);
            const wave = Math.sin(u * 8.2 - swimTime * 2.15) * (8 + u * 52);
            spine[s].x += nx * wave;
            spine[s].y += ny * wave;
            spine[s].nx = nx;
            spine[s].ny = ny;
            spine[s].u = u;
            spine[s].w = bodyHalfWidth(u);
          }
          return spine;
        }

        function update(dt) {
          swimTime += dt;
          whSpin += dt * 1.8;

          // Update background stars
          for (const st of bgStars) {
            st.x -= st.speed * dt;
            if (st.x < -4) {
              st.x = CW + 4;
              st.y = Math.random() * CH;
            }
          }

          // Update ambient nebulae
          for (const nb of ambientNebulae) {
            nb.x += nb.vx * dt;
            nb.y += nb.vy * dt;
            if (nb.x < -nb.rx) nb.x = CW + nb.rx;
            if (nb.y < -nb.ry) nb.y = CH + nb.ry;
            if (nb.y > CH + nb.ry) nb.y = -nb.ry;
          }

          // Wormhole state machine
          if (whState === 'swimming') {
            whCooldown -= dt;
            if (whCooldown <= 0 && headX > CW * 0.15 && headX < CW * 0.65) {
              triggerWormhole();
            }
          } else if (whState === 'opening') {
            whTimer += dt;
            whRadius = whTargetRadius * Math.min(1, whTimer / 1.8);
            // Steer leviathan smoothly toward the wormhole
            const desiredAngle = Math.atan2(whY - headY, whX - headX);
            let diff = desiredAngle - heading;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            heading += diff * Math.min(1, dt * 1.9);

            if (Math.hypot(whX - headX, whY - headY) < 42 || whTimer > 4.2) {
              whState = 'entering';
              whTimer = 0;
              headEntered = true;
            }
          } else if (whState === 'entering') {
            whTimer += dt;
            whRadius = whTargetRadius * (1 + Math.sin(whTimer * 4) * 0.06);
            enterProgress = Math.min(1, whTimer / 8.5);
            if (enterProgress >= 1) {
              whState = 'closing';
              whTimer = 0;
            }
          } else if (whState === 'closing') {
            whTimer += dt;
            whRadius = whTargetRadius * Math.max(0, 1 - whTimer / 1.4);
            if (whTimer >= 1.4) {
              whState = 'void';
              whTimer = 0;
            }
          } else if (whState === 'void') {
            whTimer += dt;
            if (whTimer >= 2.2) {
              // Re-open emergence wormhole on the left/opposite side
              whState = 'emerging';
              whTimer = 0;
              whX = CW * 0.14;
              whY = CH * (0.35 + Math.random() * 0.3);
              headX = whX;
              headY = whY;
              heading = (Math.random() - 0.5) * 0.35;
              headEntered = false;
              enterProgress = 0;
              pathHistory.length = 0;
              for (let i = 0; i < PATH_HIST_LEN; i++) {
                pathHistory.push({ x: headX - Math.cos(heading) * i * 6, y: headY - Math.sin(heading) * i * 6 });
              }
              for (const f of followers) {
                f.absorbed = false;
                f.x = headX - 40;
                f.y = headY;
                f.trail.forEach(p => { p.x = headX; p.y = headY; });
              }
            }
          } else if (whState === 'emerging') {
            whTimer += dt;
            if (whTimer < 1.2) {
              whRadius = whTargetRadius * (whTimer / 1.2);
            } else if (whTimer < 6.5) {
              whRadius = whTargetRadius * (1 + Math.sin(whTimer * 3) * 0.04);
            } else {
              whRadius = whTargetRadius * Math.max(0, 1 - (whTimer - 6.5) / 1.5);
            }
            if (whTimer >= 8.0) {
              whState = 'swimming';
              whCooldown = 32 + Math.random() * 14;
              whRadius = 0;
            }
          }

          // Move leviathan head when not hidden in void
          if (whState !== 'void') {
            const speed = whState === 'entering' ? 175 : 74;
            if (whState === 'swimming') {
              // Gentle sweeping cosmic patrol across the window
              const targetX = CW * 0.5 + Math.cos(swimTime * 0.11) * (CW * 0.58);
              const targetY = CH * 0.48 + Math.sin(swimTime * 0.19) * (CH * 0.22);
              const desired = Math.atan2(targetY - headY, targetX - headX);
              let diff = desired - heading;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              heading += diff * Math.min(1, dt * 0.7);
            } else if (whState === 'entering') {
              // Keep head anchored in wormhole while body pulls through
              headX += (whX - headX) * Math.min(1, dt * 4);
              headY += (whY - headY) * Math.min(1, dt * 4);
            }

            if (whState !== 'entering') {
              headX += Math.cos(heading) * speed * dt;
              headY += Math.sin(heading) * speed * dt;
            } else {
              // Advance path history as if swimming into wormhole
              const last = pathHistory[0];
              pathHistory.unshift({
                x: whX,
                y: whY
              });
              // Pull earlier history points toward wormhole
              for (let i = 1; i < pathHistory.length; i++) {
                const p = pathHistory[i];
                const dx = whX - p.x;
                const dy = whY - p.y;
                const d = Math.hypot(dx, dy) || 1;
                const pull = Math.min(d, speed * dt);
                p.x += (dx / d) * pull;
                p.y += (dy / d) * pull;
              }
              if (pathHistory.length > PATH_HIST_LEN) pathHistory.pop();
            }

            if (whState !== 'entering') {
              const last = pathHistory[0];
              if (!last || Math.hypot(headX - last.x, headY - last.y) >= 6) {
                pathHistory.unshift({ x: headX, y: headY });
                if (pathHistory.length > PATH_HIST_LEN) pathHistory.pop();
              }
            }
          }

          const spine = sampleSpine();

          // Spawn/update wake nebulae flowing around the creature
          for (const wn of wakeNebulae) {
            if (!wn.active && whState !== 'void' && Math.random() < 0.08) {
              const seg = spine[Math.floor(Math.random() * spine.length)];
              const side = Math.random() < 0.5 ? -1 : 1;
              wn.x = seg.x + seg.nx * seg.w * side * 0.75;
              wn.y = seg.y + seg.ny * seg.w * side * 0.75;
              wn.vx = seg.nx * side * (12 + Math.random() * 18) - Math.cos(heading) * 14;
              wn.vy = seg.ny * side * (12 + Math.random() * 18) - Math.sin(heading) * 14;
              wn.life = 0;
              wn.active = true;
            }
            if (wn.active) {
              wn.life += dt;
              wn.x += wn.vx * dt;
              wn.y += wn.vy * dt;
              if (wn.life >= wn.maxLife) wn.active = false;
            }
          }

          // Update smaller trailing creatures
          for (const f of followers) {
            if (whState === 'void') continue;

            if (whState === 'entering' && !f.absorbed) {
              const dx = whX - f.x;
              const dy = whY - f.y;
              const dist = Math.hypot(dx, dy) || 1;
              f.vx += (dx / dist) * 260 * dt;
              f.vy += (dy / dist) * 260 * dt;
              if (dist < 26) f.absorbed = true;
            } else if (!f.absorbed) {
              const segIdx = Math.min(spine.length - 1, Math.floor(f.offsetU * (spine.length - 1)));
              const seg = spine[segIdx];
              const bob = Math.sin(swimTime * 1.4 + f.bobPhase) * 26;
              const tx = seg.x + seg.nx * (f.lateral + bob);
              const ty = seg.y + seg.ny * (f.lateral + bob);
              f.vx += (tx - f.x) * 1.6 * dt;
              f.vy += (ty - f.y) * 1.6 * dt;
              f.vx *= 0.96;
              f.vy *= 0.96;
            }

            f.x += f.vx * dt;
            f.y += f.vy * dt;
            f.trail.unshift({ x: f.x, y: f.y });
            if (f.trail.length > 12) f.trail.pop();
          }

          return spine;
        }

        function drawWormhole(isBackLayer) {
          if (whRadius <= 1) return;
          ctx.save();
          ctx.translate(whX, whY);

          if (isBackLayer) {
            // Outer gravitational nebula halo
            ctx.globalCompositeOperation = 'screen';
            for (let i = 0; i < 3; i++) {
              ctx.save();
              ctx.rotate(whSpin * (0.4 + i * 0.25) * (i % 2 === 0 ? 1 : -1));
              const r = whRadius * (1.8 - i * 0.3);
              ctx.globalAlpha = 0.45;
              ctx.drawImage(nebulaSprites[i === 1 ? 2 : 0], -r, -r, r * 2, r * 2);
              ctx.restore();
            }

            // Swirling accretion rings
            for (let ring = 0; ring < 5; ring++) {
              const rr = whRadius * (0.45 + ring * 0.16);
              ctx.beginPath();
              ctx.arc(0, 0, rr, whSpin + ring, whSpin + ring + Math.PI * 1.45);
              ctx.strokeStyle = ring % 2 === 0 ? 'rgba(103, 232, 249, 0.55)' : 'rgba(192, 132, 252, 0.50)';
              ctx.lineWidth = 3 - ring * 0.4;
              ctx.stroke();
            }

            // Dark event horizon core
            const g = ctx.createRadialGradient(0, 0, whRadius * 0.05, 0, 0, whRadius * 0.55);
            g.addColorStop(0, 'rgba(2, 2, 8, 0.98)');
            g.addColorStop(0.7, 'rgba(10, 6, 26, 0.92)');
            g.addColorStop(1, 'rgba(88, 28, 135, 0)');
            ctx.globalCompositeOperation = 'source-over';
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(0, 0, whRadius * 0.55, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Foreground bright photon ring edge
            ctx.globalCompositeOperation = 'lighter';
            ctx.beginPath();
            ctx.arc(0, 0, whRadius * 0.42, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(216, 248, 255, 0.35)';
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }

          ctx.restore();
        }

        function render(dt) {
          const spine = update(dt);

          // 1. Deep space void gradient
          const bgGrad = ctx.createLinearGradient(0, 0, CW, CH);
          bgGrad.addColorStop(0, '#020208');
          bgGrad.addColorStop(0.5, '#060514');
          bgGrad.addColorStop(1, '#0a061c');
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, CW, CH);

          // 2. Ambient flowing nebulae
          ctx.globalCompositeOperation = 'screen';
          for (const nb of ambientNebulae) {
            ctx.save();
            ctx.translate(nb.x, nb.y);
            ctx.rotate(nb.rot);
            ctx.globalAlpha = nb.alpha;
            ctx.drawImage(nb.sprite, -nb.rx, -nb.ry, nb.rx * 2, nb.ry * 2);
            ctx.restore();
          }

          // 3. Distant background stars
          ctx.globalCompositeOperation = 'source-over';
          for (const st of bgStars) {
            const tw = 0.55 + 0.45 * Math.sin(swimTime * st.twinkle + st.phase);
            ctx.globalAlpha = st.alpha * tw;
            ctx.fillStyle = st.color;
            ctx.fillRect(st.x, st.y, st.size, st.size);
          }
          ctx.globalAlpha = 1;

          // 4. Wormhole back layer
          drawWormhole(true);

          // 5. Creature-wake nebulae flowing around the leviathan
          ctx.globalCompositeOperation = 'screen';
          for (const wn of wakeNebulae) {
            if (!wn.active) continue;
            const lifeFrac = wn.life / wn.maxLife;
            const alpha = Math.sin(lifeFrac * Math.PI) * 0.55;
            ctx.globalAlpha = alpha;
            ctx.drawImage(wn.sprite, wn.x - wn.size, wn.y - wn.size, wn.size * 2, wn.size * 2);
          }
          ctx.globalAlpha = 1;

          // 6. Enormous Star-Creature + Smaller Followers
          if (whState !== 'void') {
            // Subtle ethereal nebula core along the leviathan's spine
            ctx.globalCompositeOperation = 'screen';
            for (let s = 2; s < spine.length - 2; s += 4) {
              const seg = spine[s];
              if (whState === 'entering' && seg.u < enterProgress) continue;
              if (whState === 'emerging' && seg.u > Math.min(1, whTimer / 6.0)) continue;
              const r = seg.w * 1.35;
              ctx.globalAlpha = 0.18;
              ctx.drawImage(nebulaSprites[s % 2 === 0 ? 2 : 0], seg.x - r, seg.y - r, r * 2, r * 2);
            }

            // Constellation lines connecting key anchor stars
            ctx.globalCompositeOperation = 'lighter';
            ctx.strokeStyle = 'rgba(125, 211, 252, 0.18)';
            ctx.lineWidth = 1.1;
            const anchorPts = constellationAnchors.map(a => {
              const idx = Math.min(spine.length - 1, Math.floor(a.u * (spine.length - 1)));
              const seg = spine[idx];
              return {
                x: seg.x + seg.nx * seg.w * a.v,
                y: seg.y + seg.ny * seg.w * a.v,
                u: a.u
              };
            });
            ctx.beginPath();
            for (const [a, b] of constellationLinks) {
              const p1 = anchorPts[a];
              const p2 = anchorPts[b];
              if (whState === 'entering' && (p1.u < enterProgress || p2.u < enterProgress)) continue;
              if (whState === 'emerging' && (p1.u > whTimer / 6.0 || p2.u > whTimer / 6.0)) continue;
              ctx.moveTo(p1.x, p1.y);
              ctx.lineTo(p2.x, p2.y);
            }
            ctx.stroke();

            // Draw the 3,200 tiny stars of the leviathan + pulsing patterns
            const emergeU = whState === 'emerging' ? Math.min(1, whTimer / 6.0) : 1;

            for (let i = 0; i < leviathanStars.length; i++) {
              const st = leviathanStars[i];
              if (whState === 'entering' && st.u < enterProgress) continue;
              if (whState === 'emerging' && st.u > emergeU) continue;

              const fIdx = st.u * (spine.length - 1);
              const s0 = Math.floor(fIdx);
              const s1 = Math.min(spine.length - 1, s0 + 1);
              const frac = fIdx - s0;
              const p0 = spine[s0];
              const p1 = spine[s1];

              const sx = p0.x + (p1.x - p0.x) * frac;
              const sy = p0.y + (p1.y - p0.y) * frac;
              const nx = p0.nx + (p1.nx - p0.nx) * frac;
              const ny = p0.ny + (p1.ny - p0.ny) * frac;
              const w = p0.w + (p1.w - p0.w) * frac;

              let px = sx + nx * (st.v * w);
              let py = sy + ny * (st.v * w);

              // Gravitational spiral pull near wormhole mouth
              if ((whState === 'entering' || whState === 'opening') && whRadius > 10) {
                const dx = whX - px;
                const dy = whY - py;
                const d = Math.hypot(dx, dy);
                if (d < whRadius * 1.15) {
                  const pull = Math.pow(1 - d / (whRadius * 1.15), 2);
                  const angle = Math.atan2(dy, dx) + pull * 1.6;
                  px += Math.cos(angle) * pull * 34;
                  py += Math.sin(angle) * pull * 34;
                }
              }

              // Traveling bioluminescent pulse along body
              const wave1 = Math.max(0, Math.sin(st.u * 13.0 - swimTime * 3.1));
              const wave2 = Math.max(0, Math.sin(st.u * 21.0 - swimTime * 4.7 + 1.2));
              const twinkle = 0.65 + 0.35 * Math.sin(swimTime * 3.2 + st.phase);
              const depthShade = 0.62 + 0.38 * st.z;

              let alpha = (0.42 + 0.45 * depthShade) * twinkle;
              let sz = st.size;
              let col = st.color;

              if (st.pattern === 1) {
                // Spine & chakra nodes pulse cyan-emerald
                const p = Math.pow(wave1, 2);
                alpha = Math.min(1, alpha + p * 0.65);
                sz += p * 1.4;
                if (p > 0.55) {
                  col = '#8ef632';
                  ctx.globalAlpha = p * 0.55;
                  ctx.drawImage(emeraldGlowSprite, px - 9, py - 9, 18, 18);
                }
              } else if (st.pattern === 2) {
                // Ribbed energy chevrons pulse electric cyan
                const p = Math.pow(wave2, 2);
                alpha = Math.min(1, alpha + p * 0.6);
                sz += p * 1.1;
                if (p > 0.6) {
                  col = '#67e8f9';
                  ctx.globalAlpha = p * 0.45;
                  ctx.drawImage(starGlowSprite, px - 8, py - 8, 16, 16);
                }
              } else if (st.pattern === 3) {
                // Wing-edge ridges shimmer violet-cyan
                const p = Math.pow(wave1, 1.5);
                alpha = Math.min(1, alpha + p * 0.5);
                col = p > 0.5 ? '#a5f3fc' : '#e879f9';
                if (p > 0.72) {
                  ctx.globalAlpha = p * 0.35;
                  ctx.drawImage(starGlowSprite, px - 7, py - 7, 14, 14);
                }
              } else if (st.bright) {
                ctx.globalAlpha = 0.35 * twinkle;
                ctx.drawImage(starGlowSprite, px - 6, py - 6, 12, 12);
              }

              ctx.globalAlpha = Math.min(1, alpha);
              ctx.fillStyle = col;
              ctx.fillRect(px - sz * 0.5, py - sz * 0.5, sz, sz);
            }

            // Draw smaller cosmic creatures following the leviathan
            for (const f of followers) {
              if (f.absorbed) continue;
              const fPulse = 0.5 + 0.5 * Math.sin(swimTime * 4.2 + f.bobPhase);

              for (const st of f.stars) {
                const tIdx = Math.min(f.trail.length - 2, Math.floor(st.u * (f.trail.length - 1)));
                const p0 = f.trail[tIdx];
                const p1 = f.trail[tIdx + 1];
                const tx = p1.x - p0.x;
                const ty = p1.y - p0.y;
                const len = Math.hypot(tx, ty) || 1;
                const nx = -ty / len;
                const ny = tx / len;
                const w = (1 - st.u * 0.7) * 18 * f.scale;
                const px = p0.x + nx * st.v * w;
                const py = p0.y + ny * st.v * w;

                if (st.isCore) {
                  ctx.globalAlpha = 0.45 + 0.5 * fPulse;
                  ctx.fillStyle = f.hue;
                  ctx.fillRect(px - 1.2, py - 1.2, 2.4, 2.4);
                } else {
                  ctx.globalAlpha = 0.55 + 0.35 * Math.sin(swimTime * 3 + st.phase);
                  ctx.fillStyle = '#f1f5f9';
                  ctx.fillRect(px, py, st.size, st.size);
                }
              }

              // Soft glowing head aura for each follower
              ctx.globalAlpha = 0.25 + 0.25 * fPulse;
              ctx.drawImage(starGlowSprite, f.x - 14 * f.scale, f.y - 14 * f.scale, 28 * f.scale, 28 * f.scale);
            }
          }

          // 7. Wormhole foreground photon ring
          drawWormhole(false);
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;

          return canvas;
        }

        return { render, triggerWormhole };
      })();

  let target = null;
  let targetCtx = null;
  let lastT = 0;

  function create(canvas) {
    target = canvas;
    targetCtx = canvas.getContext('2d', { alpha: false });
    targetCtx.imageSmoothingEnabled = true;
    lastT = 0;
    // pre-roll so the leviathan is already in the window at the opening
    for (let i = 0; i < 12 * 15; i++) Engine.render(1 / 15);
    return {
      draw(t) {
        if (!targetCtx) return;
        const dt = Math.min(0.05, Math.max(0, t - lastT));
        lastT = t;
        const src = Engine.render(dt);
        if (src) {
          targetCtx.clearRect(0, 0, target.width, target.height);
          targetCtx.drawImage(src, 0, 0, target.width, target.height);
        }
      },
      triggerWormhole: Engine.triggerWormhole,
    };
  }
  return { create };
})();
