const enterScreen = document.getElementById("enter-screen");
const audio = document.getElementById("bg-audio");
const smokeCanvas = document.getElementById("smoke-canvas");
const dcBtn = document.getElementById("dc-btn");
const copyStatus = document.getElementById("copy-status");

const DISCORD_TAG = "dxdsob";
let copyTimer = null;

const SKIP_SECONDS = 15;
const AUDIO_VOLUME = 0.2;
const RENDER_SCALE = 0.55;

let entered = false;

audio.volume = AUDIO_VOLUME;

function initSmoke() {
  const gl = smokeCanvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power"
  });

  if (!gl) {
    return;
  }

  const vertexSource = `
    attribute vec2 a_pos;
    void main() {
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const fragmentSource = `
    precision mediump float;
    uniform vec2 u_resolution;
    uniform float u_time;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    float fbm(vec2 p) {
      mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 6; i++) {
        v += a * noise(p);
        p = rot * p * 2.03 + vec2(1.7, 9.2);
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / u_resolution.xy;

      // Subtle low-res pixelation for 2008 dark XP Bliss vibe (no glitch bars)
      vec2 grid = vec2(320.0, 220.0);
      vec2 qUv = floor(uv * grid) / grid;

      float t = u_time * 0.22 + 3.0;

      // Dark mode Windows XP Bliss sky
      vec3 skyTop = vec3(0.03, 0.05, 0.12);
      vec3 skyBot = vec3(0.09, 0.14, 0.26);
      vec3 col = mix(skyBot, skyTop, smoothstep(0.28, 0.98, qUv.y));

      // Drifting moody night clouds
      float c = fbm(vec2(qUv.x * 3.8 + t * 0.14, qUv.y * 5.2 - 0.8));
      float cloudMask = smoothstep(0.54, 0.78, c) * smoothstep(0.32, 0.65, qUv.y);
      col = mix(col, vec3(0.20, 0.25, 0.38), cloudMask * 0.65);

      // Dark nocturnal XP hills
      float hBack = 0.34 + 0.07 * sin(qUv.x * 4.2 + 0.5) + 0.03 * sin(qUv.x * 9.0);
      float hFront = 0.25 + 0.08 * sin(qUv.x * 3.4 + 2.4) + 0.02 * sin(qUv.x * 7.5 + 1.0);
      float hillShade = fbm(vec2(qUv.x * 8.0, qUv.y * 12.0));

      vec3 grassBack = mix(vec3(0.04, 0.11, 0.05), vec3(0.09, 0.20, 0.09), smoothstep(0.15, 0.5, qUv.y) * 0.6 + hillShade * 0.4);
      vec3 grassFront = mix(vec3(0.03, 0.09, 0.04), vec3(0.11, 0.23, 0.09), smoothstep(0.0, 0.34, qUv.y) * 0.65 + hillShade * 0.35);

      if (qUv.y < hBack) col = grassBack;
      if (qUv.y < hFront) col = grassFront;

      // Subtle atmospheric grain
      float grain = hash(qUv * 400.0 + floor(u_time * 4.0) * 0.1);
      col += (grain - 0.5) * 0.022;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  const vertexShader = compileShader(gl.VERTEX_SHADER, vertexSource);
  const fragmentShader = compileShader(gl.FRAGMENT_SHADER, fragmentSource);
  if (!vertexShader || !fragmentShader) {
    return;
  }

  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    return;
  }

  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW
  );

  const posLoc = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  const resLoc = gl.getUniformLocation(program, "u_resolution");
  const timeLoc = gl.getUniformLocation(program, "u_time");

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.floor(window.innerWidth * dpr * RENDER_SCALE));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr * RENDER_SCALE));
    smokeCanvas.width = w;
    smokeCanvas.height = h;
    gl.viewport(0, 0, w, h);
    gl.uniform2f(resLoc, w, h);
  }

  function render(now) {
    gl.uniform1f(timeLoc, now * 0.001);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    requestAnimationFrame(render);
  }

  resize();
  window.addEventListener("resize", resize);
  requestAnimationFrame(render);
}

initSmoke();

function applyStartOffset() {
  const target = Number.isFinite(audio.duration)
    ? Math.min(SKIP_SECONDS, Math.max(0, audio.duration - 0.1))
    : SKIP_SECONDS;

  if (audio.currentTime < target) {
    audio.currentTime = target;
  }

  audio.muted = false;
}

function enterSite() {
  if (entered) return;
  entered = true;

  enterScreen.classList.add("is-hidden");
  enterScreen.addEventListener(
    "transitionend",
    () => {
      enterScreen.remove();
    },
    { once: true }
  );

  document.body.classList.add("is-entering");
  setTimeout(() => {
    document.body.classList.remove("is-entering");
  }, 1850);

  if (audio.readyState >= 1) {
    applyStartOffset();
  } else {
    audio.muted = true;
    audio.addEventListener("loadedmetadata", applyStartOffset, { once: true });
  }

  audio
    .play()
    .then(() => {
      if (audio.readyState >= 1 && audio.muted) {
        applyStartOffset();
      }
    })
    .catch(() => {
      audio.muted = false;
    });
}

enterScreen.addEventListener("click", enterSite);
enterScreen.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    enterSite();
  }
});

function fallbackCopy(text) {
  const input = document.createElement("textarea");
  input.value = text;
  input.style.position = "fixed";
  input.style.opacity = "0";
  document.body.appendChild(input);
  input.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  input.remove();
  return ok;
}

function showCopyStatus(message) {
  if (!copyStatus) return;
  copyStatus.textContent = message;
  copyStatus.classList.add("is-visible");
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copyStatus.classList.remove("is-visible");
  }, 1600);
}

if (dcBtn) {
  dcBtn.addEventListener("click", () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(DISCORD_TAG)
        .then(() => showCopyStatus("copied"))
        .catch(() => showCopyStatus(fallbackCopy(DISCORD_TAG) ? "copied" : DISCORD_TAG));
    } else {
      showCopyStatus(fallbackCopy(DISCORD_TAG) ? "copied" : DISCORD_TAG);
    }
  });
}

const xpClock = document.getElementById("xp-clock");
function updateXpClock() {
  if (!xpClock) return;
  const now = new Date();
  let hours = now.getHours();
  const mins = String(now.getMinutes()).padStart(2, "0");
  const suffix = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  xpClock.textContent = `${hours}:${mins} ${suffix}`;
}
updateXpClock();
setInterval(updateXpClock, 15000);
