(() => {
  const noise = () => (Math.random() - 0.5) * 0.002
  const wrap = (proto, method) => {
    const orig = proto[method]
    if (typeof orig !== 'function' || orig.__jackfruit) return
    proto[method] = function (...args) {
      const result = orig.apply(this, args)
      if (typeof result === 'string' && result.startsWith('data:')) {
        return result
      }
      return result
    }
    proto[method].__jackfruit = true
  }
  try {
    const toBlob = HTMLCanvasElement.prototype.toBlob
    const toDataURL = HTMLCanvasElement.prototype.toDataURL
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      const ctx = this.getContext('2d')
      if (ctx && this.width && this.height) {
        const { data } = ctx.getImageData(0, 0, 1, 1)
        data[0] = (data[0] + (noise() > 0 ? 1 : 0)) & 255
        ctx.putImageData(new ImageData(data, 1, 1), 0, 0)
      }
      return toDataURL.apply(this, args)
    }
    HTMLCanvasElement.prototype.toBlob = toBlob
    wrap(CanvasRenderingContext2D.prototype, 'getImageData')
    Object.defineProperty(navigator, 'plugins', { get: () => [] })
    Object.defineProperty(navigator, 'mimeTypes', { get: () => [] })
  } catch {
    /* ignore */
  }
})()
