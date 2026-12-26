/* The streets, drawn by MapLibre GL as one layer of a Leaflet map: Leaflet moves and zooms, MapLibre follows.
   Adapted from @maplibre/maplibre-gl-leaflet 0.1.4 (ISC licence), the bridge Panskura Bazaar loads. Kept here so
   it is handed Leaflet and MapLibre directly instead of importing them a second way. */
export function glLayer(L, maplibregl) {
  const Layer = L.Layer.extend({
    options: { updateInterval: 32, padding: 0.1, pane: "tilePane" },
    initialize(options) {
      L.setOptions(this, options);
      this._throttledUpdate = L.Util.throttle(this._update, this.options.updateInterval, this);
    },
    onAdd(map) {
      if (!this._container) this._initContainer();
      map.getPane(this.options.pane).appendChild(this._container);
      this._initGL();
      this._offset = map.containerPointToLayerPoint([0, 0]);
      if (map.options.zoomAnimation)
        L.DomEvent.on(map._proxy, L.DomUtil.TRANSITION_END, this._transitionEnd, this);
    },
    onRemove(map) {
      if (map._proxy && map.options.zoomAnimation)
        L.DomEvent.off(map._proxy, L.DomUtil.TRANSITION_END, this._transitionEnd, this);
      map.getPane(this.options.pane).removeChild(this._container);
      this._glMap.remove();
      this._glMap = null;
    },
    getEvents() {
      return {
        move: this._throttledUpdate,
        zoomanim: this._animateZoom,
        zoom: this._pinchZoom,
        zoomstart: this._zoomStart,
        zoomend: this._zoomEnd,
        resize: this._resize
      };
    },
    getAttribution() {
      return this.options.attribution;
    },
    getMaplibreMap() {
      return this._glMap;
    },
    getSize() {
      return this._map.getSize().multiplyBy(1 + this.options.padding * 2);
    },
    _round: p => ({ x: Math.round(p.x), y: Math.round(p.y) }),
    _initContainer() {
      const c = (this._container = L.DomUtil.create("div", "leaflet-gl-layer"));
      this._resizeContainer();
      const offset = this._map.getSize().multiplyBy(this.options.padding),
        topLeft = this._map.containerPointToLayerPoint([0, 0]).subtract(offset);
      L.DomUtil.setPosition(c, this._round(topLeft));
    },
    _resizeContainer() {
      const size = this.getSize();
      this._container.style.width = size.x + "px";
      this._container.style.height = size.y + "px";
    },
    _initGL() {
      const center = this._map.getCenter();
      this._glMap = new maplibregl.Map({
        ...this.options.gl,
        container: this._container,
        center: [center.lng, center.lat],
        zoom: this._map.getZoom() - 1,
        attributionControl: false,
        interactive: false
      });
      // Leaflet decides the view, so MapLibre must not clamp it.
      const t = this._glMap.transform,
        proto = Object.getPrototypeOf(t),
        lat = Object.getOwnPropertyDescriptor(proto, "latRange"),
        max = Object.getOwnPropertyDescriptor(proto, "maxValidLatitude");
      if (!lat || lat.set || lat.writable) t.latRange = null;
      if (!max || max.set || max.writable) t.maxValidLatitude = Infinity;
      this._transformGL(this._glMap);
      this._canvas = this._glMap.getCanvas();
      L.DomUtil.addClass(this._canvas, "leaflet-image-layer");
      L.DomUtil.addClass(this._canvas, "leaflet-zoom-animated");
    },
    _update() {
      if (!this._map) return;
      this._offset = this._map.containerPointToLayerPoint([0, 0]);
      if (this._zooming) return;
      const offset = this._map.getSize().multiplyBy(this.options.padding),
        topLeft = this._map.containerPointToLayerPoint([0, 0]).subtract(offset);
      L.DomUtil.setPosition(this._container, this._round(topLeft));
      this._transformGL(this._glMap);
    },
    _transformGL(gl) {
      const c = this._map.getCenter();
      gl.jumpTo({ center: [c.lng, c.lat], zoom: this._map.getZoom() - 1 });
    },
    _pinchZoom() {
      const c = this._map.getCenter();
      this._glMap.jumpTo({ zoom: this._map.getZoom() - 1, center: [c.lng, c.lat] });
    },
    _animateZoom(e) {
      const map = this._map,
        scale = map.getZoomScale(e.zoom),
        padding = map.getSize().multiplyBy(this.options.padding * scale),
        half = this.getSize()._divideBy(2),
        topLeft = map
          .project(e.center, e.zoom)
          ._subtract(half)
          ._add(map._getMapPanePos().add(padding))
          ._round(),
        offset = map.project(map.getBounds().getNorthWest(), e.zoom)._subtract(topLeft);
      L.DomUtil.setTransform(this._canvas, offset.subtract(this._offset), scale);
    },
    _zoomStart() {
      this._zooming = true;
    },
    _zoomEnd() {
      const scale = this._map.getZoomScale(this._map.getZoom());
      L.DomUtil.setTransform(this._canvas, null, scale);
      this._zooming = false;
      this._update();
    },
    _transitionEnd() {
      L.Util.requestAnimFrame(function () {
        if (!this._map || !this._glMap) return;
        const zoom = this._map.getZoom(),
          c = this._map.getCenter(),
          offset = this._map.latLngToContainerPoint(this._map.getBounds().getNorthWest());
        this._resizeContainer();
        L.DomUtil.setTransform(this._canvas, offset, 1);
        this._glMap.once("moveend", L.Util.bind(this._zoomEnd, this));
        this._glMap.jumpTo({ center: [c.lng, c.lat], zoom: zoom - 1 });
      }, this);
    },
    _resize(e) {
      this._transitionEnd(e);
    }
  });
  return options => new Layer(options);
}
