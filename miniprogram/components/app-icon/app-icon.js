const ICONS = require('./icons.js');

const TONES = {
  muted: '#9AA4B7',
  text: '#F1F4F9',
  text2: '#C4CCDA',
  lime: '#D7F65C',
  ink: '#141A05',
  accent: '#FF8A4C',
  success: '#62E0B0',
  warning: '#FFB454',
  danger: '#FF7070',
  blue: '#4FD6F0'
};

Component({
  options: {
    styleIsolation: 'isolated'
  },
  properties: {
    name: { type: String, value: '' },
    size: { type: Number, value: 44 },
    tone: { type: String, value: 'muted' },
    color: { type: String, value: '' }
  },
  data: {
    boxStyle: ''
  },
  lifetimes: {
    attached() {
      this.refresh();
    }
  },
  observers: {
    'name, size, tone, color': function () {
      this.refresh();
    }
  },
  methods: {
    refresh() {
      const name = this.data.name;
      const inner = ICONS[name] || '';
      const color = this.data.color || TONES[this.data.tone] || TONES.muted;
      const size = Number(this.data.size) || 44;
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="' + color +
        '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
      const uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      this.setData({
        boxStyle: 'width:' + size + 'rpx;height:' + size + 'rpx;background-image:url("' + uri + '");'
      });
    }
  }
});
