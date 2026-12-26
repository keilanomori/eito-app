/* オリジナルキャラクター「ぽっけ」（あたまに芽が生えた、きつねの子）SVG */
(function (root) {
  'use strict';
  function mascot(cls, color) {
    const c = color || { fur: '#FF9F43', dark: '#F07F1F', cream: '#FFF4E0' };
    return '<svg class="mascot ' + (cls || '') + '" viewBox="0 0 200 224" aria-hidden="true">' +
      '<ellipse class="m-shadow" cx="100" cy="216" rx="50" ry="7" fill="#1d3557" opacity=".12"/>' +
      '<g class="m-all">' +
      '<g class="m-tail"><path d="M142 178 C188 172 200 128 176 104 C172 136 158 150 134 158 Z" fill="' + c.fur + '"/><path d="M176 104 C190 116 192 134 186 146 C178 136 172 120 176 104Z" fill="#fff"/></g>' +
      '<g class="m-body">' +
      '<ellipse cx="78" cy="206" rx="17" ry="10" fill="' + c.dark + '"/><ellipse cx="122" cy="206" rx="17" ry="10" fill="' + c.dark + '"/>' +
      '<ellipse cx="100" cy="168" rx="50" ry="42" fill="' + c.fur + '"/>' +
      '<ellipse cx="100" cy="176" rx="31" ry="28" fill="' + c.cream + '"/>' +
      '<g class="m-arm-l"><ellipse cx="56" cy="164" rx="12" ry="21" fill="' + c.dark + '"/></g>' +
      '<g class="m-arm-r"><ellipse cx="144" cy="164" rx="12" ry="21" fill="' + c.dark + '"/></g>' +
      '<path d="M58 130 Q100 150 142 130 L140 143 Q100 162 60 143Z" fill="#2EC4B6"/><path d="M118 146 l16 24 l-14 3z" fill="#22A699"/>' +
      '</g>' +
      '<g class="m-head">' +
      '<g class="m-sprout"><path d="M100 36 C100 26 100 20 101 12" stroke="#4CAF50" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M101 16 C88 2 74 8 72 14 C84 22 96 22 101 16Z" fill="#6BCB77"/><path d="M101 16 C112 0 128 4 131 10 C120 20 107 22 101 16Z" fill="#8BDB8F"/></g>' +
      '<path d="M46 72 L38 12 L94 46Z" fill="' + c.fur + '"/><path d="M52 62 L46 26 L80 48Z" fill="#FFB4B4"/>' +
      '<path d="M154 72 L162 12 L106 46Z" fill="' + c.fur + '"/><path d="M148 62 L154 26 L120 48Z" fill="#FFB4B4"/>' +
      '<ellipse cx="100" cy="88" rx="64" ry="56" fill="' + c.fur + '"/>' +
      '<ellipse cx="100" cy="106" rx="36" ry="26" fill="' + c.cream + '"/>' +
      '<g class="m-eyes"><ellipse cx="74" cy="82" rx="9" ry="11" fill="#3A2A20"/><circle cx="77.5" cy="77.5" r="3.4" fill="#fff"/><ellipse cx="126" cy="82" rx="9" ry="11" fill="#3A2A20"/><circle cx="129.5" cy="77.5" r="3.4" fill="#fff"/></g>' +
      '<g class="m-eyes-happy"><path d="M64 85 Q74 70 84 85" stroke="#3A2A20" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M116 85 Q126 70 136 85" stroke="#3A2A20" stroke-width="6" fill="none" stroke-linecap="round"/></g>' +
      '<circle cx="56" cy="104" r="10" fill="#FF7A8A" opacity=".5"/><circle cx="144" cy="104" r="10" fill="#FF7A8A" opacity=".5"/>' +
      '<ellipse cx="100" cy="96" rx="8" ry="6" fill="#3A2A20"/>' +
      '<path class="m-mouth" d="M89 107 Q95 114 100 107 Q105 114 111 107" stroke="#3A2A20" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
      '<g class="m-mouth-happy"><path d="M84 106 Q100 134 116 106 Z" fill="#B83B3B"/><path d="M92 118 Q100 130 108 118 Q100 114 92 118Z" fill="#FF8A8A"/></g>' +
      '</g></g></svg>';
  }
  root.EITO = root.EITO || {};
  root.EITO.mascot = mascot;
})(window);
