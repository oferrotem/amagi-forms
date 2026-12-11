/* Minimal signature pad: draw (pointer events) or type (rendered in Caveat). */
(function () {
  function SigPad(root, onChange) {
    this.root = root;
    this.canvas = root.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.onChange = onChange || function () {};
    this.strokes = 0;
    this.drawing = false;
    this.last = null;
    this.resize = this.resize.bind(this);
    this.resize();
    window.addEventListener('resize', this.resize);
    var self = this;
    this.canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      self.canvas.setPointerCapture(e.pointerId);
      self.drawing = true;
      self.last = self.pos(e);
      self.dot(self.last);
    });
    this.canvas.addEventListener('pointermove', function (e) {
      if (!self.drawing) return;
      var p = self.pos(e);
      self.line(self.last, p, e.pressure);
      self.last = p;
    });
    var end = function () {
      if (!self.drawing) return;
      self.drawing = false;
      self.strokes++;
      self.root.classList.remove('is-invalid');
      self.onChange();
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    this.canvas.addEventListener('pointerleave', end);
  }
  SigPad.prototype.resize = function () {
    var r = this.canvas.getBoundingClientRect();
    if (!r.width) return;
    var dpr = Math.max(window.devicePixelRatio || 1, 2);
    var prev = this.strokes ? this.canvas.toDataURL() : null;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.ctx.strokeStyle = '#1e2a4a';
    this.ctx.fillStyle = '#1e2a4a';
    if (prev) {
      var img = new Image(), ctx = this.ctx;
      img.onload = function () { ctx.drawImage(img, 0, 0, r.width, r.height); };
      img.src = prev;
    }
  };
  SigPad.prototype.pos = function (e) {
    var r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  SigPad.prototype.dot = function (p) {
    this.ctx.beginPath();
    this.ctx.arc(p.x, p.y, 1.3, 0, Math.PI * 2);
    this.ctx.fill();
  };
  SigPad.prototype.line = function (a, b, pressure) {
    var w = 2.4;
    if (pressure && pressure !== 0.5) w = 1.4 + pressure * 2.4;
    this.ctx.lineWidth = w;
    this.ctx.beginPath();
    this.ctx.moveTo(a.x, a.y);
    this.ctx.lineTo(b.x, b.y);
    this.ctx.stroke();
  };
  SigPad.prototype.clear = function () {
    var r = this.canvas.getBoundingClientRect();
    this.ctx.clearRect(0, 0, r.width, r.height);
    this.strokes = 0;
    this.onChange();
  };
  SigPad.prototype.isEmpty = function () { return this.strokes === 0; };
  SigPad.prototype.loadImage = function (dataUrl) {
    var self = this, img = new Image();
    img.onload = function () {
      var r = self.canvas.getBoundingClientRect();
      self.ctx.clearRect(0, 0, r.width, r.height);
      var scale = Math.min((r.width - 60) / img.width, (r.height - 60) / img.height, 1);
      var w = img.width * scale, h = img.height * scale;
      self.ctx.drawImage(img, 40, r.height - 50 - h, w, h);
      self.strokes = 1;
      self.onChange();
    };
    img.src = dataUrl;
  };
  /** Returns a tightly cropped transparent PNG data URL. */
  SigPad.prototype.toPNG = function () {
    return trim(this.canvas);
  };

  function trim(canvas) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width, h = canvas.height;
    var data = ctx.getImageData(0, 0, w, h).data;
    var minX = w, minY = h, maxX = -1, maxY = -1;
    for (var y = 0; y < h; y += 2) {
      for (var x = 0; x < w; x += 2) {
        if (data[(y * w + x) * 4 + 3] > 10) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return '';
    var pad = 12;
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
    maxX = Math.min(w, maxX + pad); maxY = Math.min(h, maxY + pad);
    var out = document.createElement('canvas');
    out.width = maxX - minX; out.height = maxY - minY;
    out.getContext('2d').drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  /** Render a typed name in Caveat to a PNG data URL. */
  function typedToPNG(text) {
    text = String(text || '').trim();
    if (!text) return '';
    var c = document.createElement('canvas');
    var ctx = c.getContext('2d');
    var size = 96;
    ctx.font = '600 ' + size + 'px Caveat, "Segoe Script", cursive';
    var w = Math.ceil(ctx.measureText(text).width) + 40;
    c.width = w; c.height = Math.round(size * 1.5);
    ctx.font = '600 ' + size + 'px Caveat, "Segoe Script", cursive';
    ctx.fillStyle = '#1e2a4a';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 20, c.height / 2);
    return trim(c);
  }

  window.SigPad = SigPad;
  window.typedSignaturePNG = typedToPNG;
})();
