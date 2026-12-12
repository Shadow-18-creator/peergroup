import { useEffect, useRef, useState } from 'react';

export interface ChromaticTextTunnelProps {
  text?: string;
  background?: string;
  textColor?: string;
  wallColor?: string;
  speed?: number;
  scale?: number;
  bend?: number;
  aberration?: number;
  className?: string;
}

function hexToRgbNormalized(hex: string): [number, number, number] {
  const cleaned = hex.replace('#', '').trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0.01, 0.02, 0.09];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function createTextAtlasCanvas(text: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const label = (text.trim() || 'PEERGROUP').toUpperCase();
  const rows = 4;
  const rowH = canvas.height / rows;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let r = 0; r < rows; r++) {
    const y = r * rowH + rowH * 0.5;
    // Thin architectural horizontal divider line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, r * rowH + 1);
    ctx.lineTo(canvas.width, r * rowH + 1);
    ctx.stroke();

    // Bold repeated typographic band
    ctx.font = '800 84px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    const offset = r % 2 === 0 ? 0 : 256;
    const repeated = `${label}  ·  ${label}  ·  ${label}`;
    ctx.fillText(repeated, canvas.width * 0.5 + offset, y);
    ctx.fillText(repeated, canvas.width * 0.5 + offset - canvas.width, y);
  }

  return canvas;
}

const VERTEX_SHADER = `
  attribute vec2 aPosition;
  varying vec2 vUv;
  void main() {
    vUv = aPosition * 0.5 + 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D uTextMap;
  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec2 uPointer;
  uniform vec3 uBgColor;
  uniform vec3 uTextColor;
  uniform vec3 uWallColor;
  uniform float uSpeed;
  uniform float uScale;
  uniform float uBend;
  uniform float uAberration;

  vec2 tunnelUv(vec2 p, float zOffset) {
    float r = max(length(p), 0.025);
    float angle = atan(p.y, p.x) / 6.2831853 + 0.5;
    float depth = (0.48 * uScale) / r + zOffset;
    return vec2(angle * 2.0, depth);
  }

  void main() {
    vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
    vec2 centered = (vUv - 0.5) * 2.0 * aspect;

    // Smooth pointer-driven tunnel curvature
    float dist = length(centered);
    vec2 bendOffset = uPointer * uBend * (0.25 + 0.55 * dist);
    vec2 p = centered - bendOffset;

    float r = length(p);
    float zMove = uTime * uSpeed;

    // Chromatic dispersion along radial direction (electric cyan / cobalt split)
    float chroma = uAberration * 0.018 * smoothstep(0.06, 1.15, r);
    vec2 dir = r > 0.0001 ? p / r : vec2(0.0);

    vec2 uvR = tunnelUv(p + dir * chroma * 0.65, zMove);
    vec2 uvG = tunnelUv(p, zMove);
    vec2 uvB = tunnelUv(p - dir * chroma * 1.15, zMove);

    float glyphR = texture2D(uTextMap, fract(uvR)).r;
    float glyphG = texture2D(uTextMap, fract(uvG)).r;
    float glyphB = texture2D(uTextMap, fract(uvB)).r;

    // Depth lighting & radial vignette toward tunnel vanishing point
    float depthFade = smoothstep(0.05, 0.72, r);
    float coreGlow = exp(-r * 3.1) * 0.65;

    // Blue & cyan chromatic split
    vec3 chromaGlyph = vec3(
      glyphR * uTextColor.r * 0.85,
      glyphG * mix(uTextColor.g, 0.92, 0.55),
      glyphB * 1.0
    );

    // Subtle tunnel ribs & wall illumination
    float rib = 0.5 + 0.5 * sin(uvG.y * 12.56637);
    vec3 wall = mix(uBgColor, uWallColor, depthFade * (0.55 + 0.45 * rib));

    vec3 cyanTint = vec3(0.0, 0.85, 1.0);
    vec3 color = wall;
    color += chromaGlyph * depthFade * 1.15;
    color += cyanTint * glyphB * chroma * 14.0 * depthFade;
    color += mix(uWallColor, cyanTint, 0.6) * coreGlow;

    // Soft outer vignette so edge stays deep midnight navy
    float edgeVig = 1.0 - smoothstep(1.25, 2.1, dist);
    color = mix(uBgColor, color, clamp(edgeVig + 0.25, 0.0, 1.0));

    gl_FragColor = vec4(color, 1.0);
  }
`;

export function ChromaticTextTunnel({
  text = 'PEERGROUP',
  background = '#020617',
  textColor = '#E0F2FE',
  wallColor = '#0B2A5B',
  speed = 41,
  scale = 50,
  bend = 32,
  aberration = 100,
  className = '',
}: ChromaticTextTunnelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';

    const gl = (canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' }) ||
      canvas.getContext('webgl', { antialias: false })) as WebGLRenderingContext | WebGL2RenderingContext | null;

    if (!gl) {
      setWebglUnavailable(true);
      return;
    }

    // Detect software WebGL to pace frames safely via fence/timeout
    const isSoftwareGl = (() => {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const compileShader = (type: number, source: string): WebGLShader | null => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vs = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      setWebglUnavailable(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setWebglUnavailable(true);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      setWebglUnavailable(true);
      return;
    }

    container.appendChild(canvas);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);

    // Full-screen quad
    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, 'aPosition');
    gl.useProgram(program);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    // Procedural repeating text atlas texture
    const atlas = createTextAtlasCanvas(text);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);

    // Uniform locations
    const uTextMap = gl.getUniformLocation(program, 'uTextMap');
    const uTime = gl.getUniformLocation(program, 'uTime');
    const uResolution = gl.getUniformLocation(program, 'uResolution');
    const uPointer = gl.getUniformLocation(program, 'uPointer');
    const uBgColor = gl.getUniformLocation(program, 'uBgColor');
    const uTextColor = gl.getUniformLocation(program, 'uTextColor');
    const uWallColor = gl.getUniformLocation(program, 'uWallColor');
    const uSpeed = gl.getUniformLocation(program, 'uSpeed');
    const uScale = gl.getUniformLocation(program, 'uScale');
    const uBend = gl.getUniformLocation(program, 'uBend');
    const uAberration = gl.getUniformLocation(program, 'uAberration');

    const bgRgb = hexToRgbNormalized(background);
    const textRgb = hexToRgbNormalized(textColor);
    const wallRgb = hexToRgbNormalized(wallColor);

    const normalizedSpeed = reducedMotion ? 0 : (speed / 41) * 0.95;
    const normalizedScale = Math.max(0.4, scale / 50);
    const normalizedBend = reducedMotion ? 0 : (bend / 100) * 0.65;
    const normalizedAberration = aberration / 100;

    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;
    const resize = () => {
      const dpr = isSoftwareGl ? 0.5 : Math.min(2, window.devicePixelRatio || 1);
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // Pointer interaction with smooth damping
    const targetPointer = { x: 0, y: 0 };
    const currentPointer = { x: 0, y: 0 };

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetPointer.x = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      targetPointer.y = -(((e.clientY - rect.top) / rect.height - 0.5) * 2);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let alive = true;
    let frameId = 0;
    const startMs = performance.now();
    let lastMs = startMs;

    const renderFrame = (nowMs: number) => {
      const dt = Math.min(0.08, Math.max(0.008, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const elapsed = (nowMs - startMs) / 1000;

      const damp = 1 - Math.exp(-6 * dt);
      currentPointer.x += (targetPointer.x - currentPointer.x) * damp;
      currentPointer.y += (targetPointer.y - currentPointer.y) * damp;

      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(uTextMap, 0);
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform2f(uPointer, currentPointer.x, currentPointer.y);
      gl.uniform3f(uBgColor, bgRgb[0], bgRgb[1], bgRgb[2]);
      gl.uniform3f(uTextColor, textRgb[0], textRgb[1], textRgb[2]);
      gl.uniform3f(uWallColor, wallRgb[0], wallRgb[1], wallRgb[2]);
      gl.uniform1f(uSpeed, normalizedSpeed);
      gl.uniform1f(uScale, normalizedScale);
      gl.uniform1f(uBend, normalizedBend);
      gl.uniform1f(uAberration, normalizedAberration);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const scheduleSoftwareNext = (cb: () => void) => {
      if ('fenceSync' in gl) {
        const gl2 = gl as WebGL2RenderingContext;
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        const poll = () => {
          if (!alive) return;
          const state = sync && gl2.getSyncParameter(sync, gl2.SYNC_STATUS);
          if (state === gl2.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl2.deleteSync(sync);
            frameId = window.setTimeout(cb, 120);
          }
        };
        frameId = window.setTimeout(poll, 10);
      } else {
        frameId = window.setTimeout(cb, 120);
      }
    };

    const tick = () => {
      if (!alive) return;
      renderFrame(performance.now());
      if (reducedMotion) return;
      if (isSoftwareGl) {
        scheduleSoftwareNext(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      gl.deleteTexture(texture);
      gl.deleteBuffer(quadBuf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, [text, background, textColor, wallColor, speed, scale, bend, aberration]);

  if (webglUnavailable) {
    return (
      <div
        className={`relative h-full w-full overflow-hidden ${className}`}
        data-testid="chromatic-tunnel-fallback"
        style={{
          background: `radial-gradient(ellipse 80% 70% at 50% 50%, ${wallColor} 0%, ${background} 74%)`,
        }}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-35"
          style={{
            background:
              'radial-gradient(circle 340px at 50% 50%, rgba(0, 217, 255, 0.4), transparent 72%)',
          }}
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="chromatic-text-tunnel"
      className={`relative h-full w-full overflow-hidden ${className}`}
      style={{ backgroundColor: background }}
    />
  );
}

export default ChromaticTextTunnel;
