/* eslint-disable */
// ASCII Rain — Originkit

"use client";

import { useEffect, useRef, type CSSProperties } from "react";

const DEFAULTS = {
    headColor: "#FFFFFF",
    trailColor: "#F7FF00",
    glyphSize: 10,
    speed: 6,
    angle: 0,
    density: 50,
    trail: 18,
    glyphs: "ｱｲｳｴｵｶｷｸ0123456789ABCDEFｸｿﾝ",
    shuffle: true,
    shuffleGlyphs: "ｱｲｳｴｵｶｷｸ0123456789ABCDEFｸｿﾝ",
}

// A stream either runs the full height or dies somewhere past this much of it —
// never sooner, so every column gets well down the frame before it goes.
const MIN_BURNOUT = 0.75
// Share of streams that make it all the way across without fading.
const CROSSING_SHARE = 0.35

interface DigitalRainProps {
    headColor?: string
    trailColor?: string
    glyphSize?: number
    speed?: number
    angle?: number
    density?: number
    trail?: number
    glyphs?: string
    shuffle?: boolean
    shuffleGlyphs?: string
    paused?: boolean
    style?: CSSProperties
}

interface Stream {
    /** Head position down the column, in pixels. Negative means still above the top. */
    y: number
    /** Pixels per second this stream falls. */
    rate: number
    /** Height fraction at which it starts dying; Infinity means it crosses. */
    burnout: number
    /** Current opacity, driven down once past burnout. */
    alpha: number
    /** The glyphs it is carrying, head first. Held steady so they stay readable. */
    chars: string[]
}

interface Column {
    /** Streams currently in flight here, oldest first. */
    streams: Stream[]
    /** How far the newest stream must fall before the next one is released. */
    releaseAt: number
}

// A column releases its next stream once the current one is this far down —
// randomised per release, so the columns never fall into a repeating pattern.
const MIN_RELEASE = 0.3
const MAX_RELEASE = 0.8

function __OriginkitBase_DigitalRain(props: DigitalRainProps) {
    const {
        headColor = DEFAULTS.headColor,
        trailColor = DEFAULTS.trailColor,
        glyphSize = DEFAULTS.glyphSize,
        speed = DEFAULTS.speed,
        angle = DEFAULTS.angle,
        density = DEFAULTS.density,
        trail = DEFAULTS.trail,
        glyphs = DEFAULTS.glyphs,
        shuffle = DEFAULTS.shuffle,
        shuffleGlyphs = DEFAULTS.shuffleGlyphs,
        paused = false,
        style,
    } = props

    const wrapRef = useRef<HTMLDivElement | null>(null)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const pausedRef = useRef(paused)
    const visibleRef = useRef(true)
    const resumeRafRef = useRef<(() => void) | null>(null)

    pausedRef.current = paused

    useEffect(() => {
        if (!paused && visibleRef.current) {
            resumeRafRef.current?.()
        }
    }, [paused])

    useEffect(() => {
        const wrapEl = wrapRef.current
        const canvasEl = canvasRef.current
        if (!wrapEl || !canvasEl) return
        const context = canvasEl.getContext("2d")
        if (!context) return
        const wrap: HTMLDivElement = wrapEl
        const canvas: HTMLCanvasElement = canvasEl
        const ctx: CanvasRenderingContext2D = context

        // Shuffle on: draw from the Shuffle Characters set, and churn between them
        // over time. Shuffle off: fill from the plain Characters set once and hold
        // it — the streams still fall, but each glyph stays put.
        const source = shuffle
            ? shuffleGlyphs || DEFAULTS.shuffleGlyphs
            : glyphs || DEFAULTS.glyphs
        const chars = [...source]
        const pick = () => chars[Math.floor(Math.random() * chars.length)]
        const rad = (angle * Math.PI) / 180
        const rate = speed * glyphSize // pixels per second
        // Density 50 packs the columns one glyph apart; 1 spreads them right out.
        const gap = glyphSize * (1 + (50 - density) / 12)
        const tailLength = Math.max(1, Math.round(trail))

        let alive = true
        let raf = 0
        let last = 0
        let w = 0
        let h = 0
        let span = 0
        let cols = 0
        let columns: Column[] = []

        function spawn(y: number): Stream {
            return {
                y,
                // A little rate scatter so the field never falls in lockstep.
                rate: rate * (0.75 + Math.random() * 0.5),
                burnout:
                    Math.random() < CROSSING_SHARE
                        ? Infinity
                        : MIN_BURNOUT + Math.random() * (1 - MIN_BURNOUT),
                alpha: 1,
                chars: Array.from({ length: tailLength }, pick),
            }
        }

        function nextRelease(): number {
            return (
                span *
                (MIN_RELEASE + Math.random() * (MAX_RELEASE - MIN_RELEASE))
            )
        }

        function layout() {
            const dpr = Math.min(2, window.devicePixelRatio || 1)
            w = wrap.clientWidth || 360
            h = wrap.clientHeight || 320
            canvas.width = Math.round(w * dpr)
            canvas.height = Math.round(h * dpr)
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
            // Tilting the field means drawing past the corners, so lay the columns
            // out across the diagonal. Anything less and the angle bares the edges.
            span = Math.hypot(w, h)
            cols = Math.max(1, Math.ceil(span / gap))
            // Seed each column mid-flight so the frame is already raining on the
            // very first paint instead of waiting for streams to arrive.
            columns = Array.from({ length: cols }, () => {
                const startY = Math.random() * span * 1.15 - span * 0.15
                return {
                    streams: [spawn(startY)],
                    releaseAt: nextRelease(),
                }
            })
        }

        function draw(dt: number) {
            ctx.clearRect(0, 0, w, h)
            ctx.save()
            ctx.translate(w / 2, h / 2)
            ctx.rotate(rad)
            ctx.translate(-span / 2, -span / 2)
            ctx.font = `${glyphSize}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`
            ctx.textAlign = "center"
            ctx.textBaseline = "top"

            const tailPx = tailLength * glyphSize

            for (let c = 0; c < columns.length; c++) {
                const col = columns[c]
                const x = c * gap + gap * 0.5

                for (let sIdx = col.streams.length - 1; sIdx >= 0; sIdx--) {
                    const s = col.streams[sIdx]
                    if (dt > 0 && speed > 0) {
                        const prevRow = Math.floor(s.y / glyphSize)
                        s.y += s.rate * dt
                        const nextRow = Math.floor(s.y / glyphSize)

                        if (nextRow > prevRow) {
                            // Shift trail glyphs down one cell as the head advances
                            const steps = Math.min(tailLength, nextRow - prevRow)
                            for (let k = 0; k < steps; k++) {
                                s.chars.pop()
                                s.chars.unshift(pick())
                            }
                        }

                        if (shuffle && Math.random() < Math.min(0.35, dt * 6)) {
                            const idx = Math.floor(Math.random() * s.chars.length)
                            s.chars[idx] = pick()
                        }

                        if (s.burnout !== Infinity && s.y / span >= s.burnout) {
                            s.alpha = Math.max(0, s.alpha - dt * 1.8)
                        }
                    }

                    if (s.alpha <= 0.01 || s.y - tailPx > span + glyphSize) {
                        col.streams.splice(sIdx, 1)
                        continue
                    }

                    for (let i = 0; i < s.chars.length; i++) {
                        const gy = s.y - i * glyphSize
                        if (gy < -glyphSize || gy > span + glyphSize) continue
                        const fade = i === 0 ? 1 : Math.max(0, 1 - i / tailLength)
                        const alpha = fade * fade * s.alpha
                        if (alpha <= 0.01) continue

                        ctx.globalAlpha = alpha
                        ctx.fillStyle = i === 0 ? headColor : trailColor
                        ctx.fillText(s.chars[i], x, gy)
                    }
                }

                const newest = col.streams[col.streams.length - 1]
                if (!newest || newest.y >= col.releaseAt) {
                    col.streams.push(spawn(-Math.random() * glyphSize * 6))
                    col.releaseAt = nextRelease()
                }
            }

            ctx.globalAlpha = 1
            ctx.restore()
        }

        function tick(now: number) {
            if (!alive || pausedRef.current || !visibleRef.current) {
                raf = 0
                last = 0
                return
            }
            const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
            last = now
            draw(dt)
            if (speed > 0) {
                raf = requestAnimationFrame(tick)
            } else {
                raf = 0
            }
        }

        function startRaf() {
            if (!alive || raf !== 0 || speed <= 0 || pausedRef.current || !visibleRef.current) {
                return
            }
            last = 0
            raf = requestAnimationFrame(tick)
        }

        resumeRafRef.current = startRaf

        layout()
        draw(0)
        startRaf()

        const io = new IntersectionObserver(
            (entries) => {
                const isIntersecting = entries[0]?.isIntersecting ?? true
                visibleRef.current = isIntersecting
                if (isIntersecting) {
                    startRaf()
                } else if (raf !== 0) {
                    cancelAnimationFrame(raf)
                    raf = 0
                    last = 0
                }
            },
            { threshold: 0.01 }
        )
        io.observe(wrap)

        const ro = new ResizeObserver(() => {
            layout()
            draw(0)
        })
        ro.observe(wrap)

        return () => {
            alive = false
            resumeRafRef.current = null
            cancelAnimationFrame(raf)
            io.disconnect()
            ro.disconnect()
        }
    }, [
        headColor,
        trailColor,
        glyphSize,
        speed,
        angle,
        density,
        trail,
        glyphs,
        shuffle,
        shuffleGlyphs,
    ])

    return (
        <div
            ref={wrapRef}
            aria-hidden="true"
            style={{
                position: "relative",
                width: "100%",
                height: "100%",
                overflow: "hidden",
                pointerEvents: "none",
                ...style,
            }}
        >
            <canvas
                ref={canvasRef}
                style={{
                    display: "block",
                    width: "100%",
                    height: "100%",
                }}
            />
        </div>
    )
}

export { __OriginkitBase_DigitalRain as DigitalRain }
export default __OriginkitBase_DigitalRain
