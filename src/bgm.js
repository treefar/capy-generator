// 生成式 BGM（五聲音階溫泉風）與簡單音效，全部 WebAudio 合成
const SCALE = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25] // C 五聲音階

class Bgm {
  constructor() {
    this.ctx = null
    this.on = false
    this.bgmGain = null
    this.sfxGain = null
    this.delay = null
    this._melodyTimer = null
  }

  _ensure() {
    if (this.ctx) return
    this.ctx = new (window.AudioContext || window.webkitAudioContext)()
    this.sfxGain = this.ctx.createGain()
    this.sfxGain.gain.value = 0.5
    this.sfxGain.connect(this.ctx.destination)
    this.bgmGain = this.ctx.createGain()
    this.bgmGain.gain.value = 0
    this.bgmGain.connect(this.ctx.destination)
    // 迴聲
    this.delay = this.ctx.createDelay()
    this.delay.delayTime.value = 0.32
    const fb = this.ctx.createGain()
    fb.gain.value = 0.3
    const wet = this.ctx.createGain()
    wet.gain.value = 0.35
    this.delay.connect(fb).connect(this.delay)
    this.delay.connect(wet).connect(this.bgmGain)
    // 底層 pad：純五度
    for (const f of [130.81, 196.0]) {
      const o = this.ctx.createOscillator()
      o.type = 'sine'
      o.frequency.value = f
      const g = this.ctx.createGain()
      g.gain.value = 0.045
      const lp = this.ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 480
      o.connect(lp).connect(g).connect(this.bgmGain)
      o.start()
    }
  }

  _note() {
    if (!this.on) return
    const t = this.ctx.currentTime
    const f = SCALE[Math.floor(Math.random() * SCALE.length)] * (Math.random() < 0.2 ? 2 : 1)
    const o = this.ctx.createOscillator()
    o.type = 'triangle'
    o.frequency.value = f
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.11, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.4)
    o.connect(g)
    g.connect(this.bgmGain)
    g.connect(this.delay)
    o.start(t)
    o.stop(t + 1.6)
    this._melodyTimer = setTimeout(() => this._note(), 1200 + Math.random() * 1600)
  }

  toggle() {
    this._ensure()
    if (this.ctx.state === 'suspended') this.ctx.resume()
    this.on = !this.on
    const t = this.ctx.currentTime
    this.bgmGain.gain.cancelScheduledValues(t)
    this.bgmGain.gain.linearRampToValueAtTime(this.on ? 0.55 : 0, t + 0.8)
    if (this.on) this._note()
    else if (this._melodyTimer) clearTimeout(this._melodyTimer)
    return this.on
  }

  // 捏水豚的啾啾聲
  squeak() {
    this._ensure()
    if (this.ctx.state === 'suspended') this.ctx.resume()
    const t = this.ctx.currentTime
    const o = this.ctx.createOscillator()
    o.type = 'triangle'
    o.frequency.setValueAtTime(860, t)
    o.frequency.exponentialRampToValueAtTime(560, t + 0.11)
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.001, t)
    g.gain.linearRampToValueAtTime(0.14, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13)
    o.connect(g).connect(this.sfxGain)
    o.start(t)
    o.stop(t + 0.15)
  }

  // 雷聲：濾波噪音
  thunder() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const dur = 1.5
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * dur, this.ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length)
    const src = this.ctx.createBufferSource()
    src.buffer = buf
    const bp = this.ctx.createBiquadFilter()
    bp.type = 'lowpass'
    bp.frequency.setValueAtTime(320, t)
    bp.frequency.exponentialRampToValueAtTime(90, t + dur)
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0, t)
    g.gain.linearRampToValueAtTime(0.3, t + 0.06)
    g.gain.exponentialRampToValueAtTime(0.001, t + dur)
    src.connect(bp).connect(g).connect(this.sfxGain)
    src.start(t)
  }
}

export const bgm = new Bgm()
