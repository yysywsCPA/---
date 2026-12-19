Component({
  options: {
    styleIsolation: 'isolated'
  },
  data: {
    text: '',
    show: false
  },
  lifetimes: {
    detached() {
      if (this._timer) clearTimeout(this._timer);
    }
  },
  methods: {
    show(text, duration) {
      if (this._timer) clearTimeout(this._timer);
      this.setData({ text: text || '', show: true });
      this._timer = setTimeout(() => {
        this.setData({ show: false });
      }, duration || 1700);
    },
    hide() {
      if (this._timer) clearTimeout(this._timer);
      this.setData({ show: false });
    }
  }
});
