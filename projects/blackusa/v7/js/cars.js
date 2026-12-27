/* BlackUSA — каталог автомобилей (30 машин, 3 класса по 10).
   Файл без зависимостей: работает и в браузере, и в Node (для проверок). */
(function (global) {
  'use strict';

  var CAR_CLASSES = {
    low:  { id: 'low',  title: 'Низкий класс',  short: 'Низкий',  color: '#5fb3ff' },
    mid:  { id: 'mid',  title: 'Средний класс', short: 'Средний', color: '#ffc94d' },
    high: { id: 'high', title: 'Высокий класс', short: 'Высокий', color: '#ff5d6c' }
  };

  /* type — силуэт кузова для 3D-модели: classic | hatch | sedan | coupe | suv | super | hyper
     drive — FWD / RWD / AWD, grip — коэффициент сцепления шин, downforce — прижимная сила (Н на (м/с)^2) */
  var CAR_CATALOG = [
    /* ================= НИЗКИЙ КЛАСС ================= */
    { id: 'vaz2107', name: 'ВАЗ-2107', cls: 'low', hp: 75, vmax: 150, mass: 1015, drive: 'RWD',
      grip: 0.92, downforce: 0, type: 'classic', L: 4.15, W: 1.62, H: 1.44, wheelR: 0.31, color: '#b9b3a3',
      engine: '1.6, 8 клапанов' },
    { id: 'vaz21099', name: 'ВАЗ-21099', cls: 'low', hp: 78, vmax: 160, mass: 985, drive: 'FWD',
      grip: 0.92, downforce: 0, type: 'sedan', L: 4.20, W: 1.65, H: 1.40, wheelR: 0.31, color: '#8f1d24',
      engine: '1.5, 8 клапанов' },
    { id: 'vaz2114', name: 'ВАЗ-2114', cls: 'low', hp: 83, vmax: 165, mass: 1010, drive: 'FWD',
      grip: 0.93, downforce: 0, type: 'hatch', L: 4.11, W: 1.65, H: 1.40, wheelR: 0.31, color: '#28518c',
      engine: '1.6, 8 клапанов' },
    { id: 'vaz2115', name: 'ВАЗ-2115', cls: 'low', hp: 83, vmax: 168, mass: 1015, drive: 'FWD',
      grip: 0.93, downforce: 0, type: 'sedan', L: 4.33, W: 1.65, H: 1.40, wheelR: 0.31, color: '#c9ccd0',
      engine: '1.6, 8 клапанов' },
    { id: 'priora', name: 'Lada Priora', cls: 'low', hp: 106, vmax: 180, mass: 1080, drive: 'FWD',
      grip: 0.94, downforce: 0, type: 'sedan', L: 4.35, W: 1.68, H: 1.42, wheelR: 0.32, color: '#2e5a3c',
      engine: '1.6, 16 клапанов' },
    { id: 'granta', name: 'Lada Granta', cls: 'low', hp: 90, vmax: 175, mass: 1040, drive: 'FWD',
      grip: 0.93, downforce: 0, type: 'sedan', L: 4.27, W: 1.70, H: 1.42, wheelR: 0.32, color: '#ecebe6',
      engine: '1.6, 16 клапанов' },
    { id: 'vesta', name: 'Lada Vesta', cls: 'low', hp: 106, vmax: 185, mass: 1150, drive: 'FWD',
      grip: 0.95, downforce: 0, type: 'sedan', L: 4.41, W: 1.76, H: 1.50, wheelR: 0.33, color: '#b07a2a',
      engine: '1.6, 16 клапанов' },
    { id: 'niva', name: 'Lada Niva Legend', cls: 'low', hp: 83, vmax: 150, mass: 1285, drive: 'AWD',
      grip: 0.95, downforce: 0, type: 'suv', L: 3.74, W: 1.68, H: 1.64, wheelR: 0.36, color: '#54613f',
      engine: '1.7, 4x4' },
    { id: 'kalina', name: 'Lada Kalina', cls: 'low', hp: 90, vmax: 170, mass: 1080, drive: 'FWD',
      grip: 0.93, downforce: 0, type: 'hatch', L: 4.04, W: 1.70, H: 1.50, wheelR: 0.32, color: '#b4322c',
      engine: '1.6, 16 клапанов' },
    { id: 'oka', name: 'ВАЗ-1111 «Ока»', cls: 'low', hp: 53, vmax: 140, mass: 675, drive: 'FWD',
      grip: 0.90, downforce: 0, type: 'hatch', L: 3.20, W: 1.42, H: 1.40, wheelR: 0.28, color: '#e3dcc8',
      engine: '0.75, 2 цилиндра' },

    /* ================= СРЕДНИЙ КЛАСС ================= */
    { id: 'camry', name: 'Toyota Camry 3.5', cls: 'mid', hp: 249, vmax: 220, mass: 1600, drive: 'FWD',
      grip: 1.08, downforce: 0.15, type: 'sedan', L: 4.88, W: 1.84, H: 1.45, wheelR: 0.34, color: '#dfe1e4',
      engine: '3.5 V6' },
    { id: 'kia_k5', name: 'Kia K5 GT', cls: 'mid', hp: 245, vmax: 240, mass: 1600, drive: 'FWD',
      grip: 1.08, downforce: 0.15, type: 'sedan', L: 4.90, W: 1.86, H: 1.45, wheelR: 0.34, color: '#8f959b',
      engine: '2.5 турбо' },
    { id: 'octavia_rs', name: 'Skoda Octavia RS', cls: 'mid', hp: 245, vmax: 250, mass: 1470, drive: 'FWD',
      grip: 1.10, downforce: 0.18, type: 'sedan', L: 4.70, W: 1.83, H: 1.46, wheelR: 0.34, color: '#2f6b58',
      engine: '2.0 TSI' },
    { id: 'bmw330', name: 'BMW 330i xDrive', cls: 'mid', hp: 258, vmax: 250, mass: 1650, drive: 'AWD',
      grip: 1.10, downforce: 0.18, type: 'sedan', L: 4.71, W: 1.83, H: 1.44, wheelR: 0.34, color: '#1e4f9c',
      engine: '2.0 турбо' },
    { id: 'e300', name: 'Mercedes-Benz E 300', cls: 'mid', hp: 258, vmax: 250, mass: 1750, drive: 'RWD',
      grip: 1.08, downforce: 0.15, type: 'sedan', L: 4.94, W: 1.85, H: 1.46, wheelR: 0.35, color: '#18191b',
      engine: '2.0 турбо' },
    { id: 'a6', name: 'Audi A6 55 TFSI', cls: 'mid', hp: 340, vmax: 250, mass: 1800, drive: 'AWD',
      grip: 1.10, downforce: 0.18, type: 'sedan', L: 4.94, W: 1.89, H: 1.46, wheelR: 0.35, color: '#6a6f75',
      engine: '3.0 V6 TFSI' },
    { id: 'es350', name: 'Lexus ES 350', cls: 'mid', hp: 249, vmax: 210, mass: 1700, drive: 'FWD',
      grip: 1.07, downforce: 0.12, type: 'sedan', L: 4.98, W: 1.87, H: 1.45, wheelR: 0.35, color: '#e9e5da',
      engine: '3.5 V6' },
    { id: 'x5', name: 'BMW X5 xDrive40i', cls: 'mid', hp: 340, vmax: 243, mass: 2170, drive: 'AWD',
      grip: 1.06, downforce: 0.10, type: 'suv', L: 4.92, W: 2.00, H: 1.75, wheelR: 0.39, color: '#3a3f45',
      engine: '3.0 турбо' },
    { id: 'mustang', name: 'Ford Mustang GT', cls: 'mid', hp: 450, vmax: 250, mass: 1740, drive: 'RWD',
      grip: 1.12, downforce: 0.20, type: 'coupe', L: 4.80, W: 1.92, H: 1.38, wheelR: 0.35, color: '#c8202f',
      engine: '5.0 V8' },
    { id: 'model3', name: 'Tesla Model 3 Performance', cls: 'mid', hp: 498, vmax: 255, mass: 1840, drive: 'AWD',
      grip: 1.12, downforce: 0.16, type: 'sedan', L: 4.72, W: 1.85, H: 1.44, wheelR: 0.34, color: '#f2f2f2',
      engine: 'электро, 2 мотора' },

    /* ================= ВЫСОКИЙ КЛАСС ================= */
    { id: 'aventador', name: 'Lamborghini Aventador SVJ', cls: 'high', hp: 770, vmax: 350, mass: 1525, drive: 'AWD',
      grip: 1.34, downforce: 0.95, type: 'super', L: 4.94, W: 2.10, H: 1.14, wheelR: 0.36, color: '#a6c92c',
      engine: '6.5 V12' },
    { id: 'huracan', name: 'Lamborghini Huracán EVO', cls: 'high', hp: 640, vmax: 325, mass: 1420, drive: 'AWD',
      grip: 1.32, downforce: 0.85, type: 'super', L: 4.52, W: 1.93, H: 1.17, wheelR: 0.35, color: '#f2b705',
      engine: '5.2 V10' },
    { id: 'f8', name: 'Ferrari F8 Tributo', cls: 'high', hp: 720, vmax: 340, mass: 1330, drive: 'RWD',
      grip: 1.33, downforce: 0.90, type: 'super', L: 4.61, W: 1.98, H: 1.21, wheelR: 0.36, color: '#d5121c',
      engine: '3.9 V8 битурбо' },
    { id: 'sf90', name: 'Ferrari SF90 Stradale', cls: 'high', hp: 1000, vmax: 340, mass: 1570, drive: 'AWD',
      grip: 1.35, downforce: 0.95, type: 'super', L: 4.71, W: 1.98, H: 1.19, wheelR: 0.36, color: '#f3cf35',
      engine: '4.0 V8 + электро' },
    { id: 'gt3rs', name: 'Porsche 911 GT3 RS', cls: 'high', hp: 525, vmax: 296, mass: 1450, drive: 'RWD',
      grip: 1.36, downforce: 1.05, type: 'super', L: 4.57, W: 1.90, H: 1.28, wheelR: 0.36, color: '#eceff1',
      engine: '4.0 оппозитный' },
    { id: 'mclaren720', name: 'McLaren 720S', cls: 'high', hp: 720, vmax: 341, mass: 1420, drive: 'RWD',
      grip: 1.33, downforce: 0.90, type: 'super', L: 4.54, W: 1.93, H: 1.20, wheelR: 0.36, color: '#ff6a1a',
      engine: '4.0 V8 Twin-Turbo' },
    { id: 'chiron', name: 'Bugatti Chiron', cls: 'high', hp: 1500, vmax: 420, mass: 1995, drive: 'AWD',
      grip: 1.36, downforce: 0.80, type: 'hyper', L: 4.54, W: 2.04, H: 1.21, wheelR: 0.37, color: '#28457e',
      engine: '8.0 W16, 4 турбо' },
    { id: 'jesko', name: 'Koenigsegg Jesko', cls: 'high', hp: 1600, vmax: 470, mass: 1420, drive: 'RWD',
      grip: 1.34, downforce: 1.10, type: 'hyper', L: 4.61, W: 2.03, H: 1.21, wheelR: 0.37, color: '#e8e8e8',
      engine: '5.0 V8 битурбо' },
    { id: 'huayra', name: 'Pagani Huayra', cls: 'high', hp: 730, vmax: 383, mass: 1350, drive: 'RWD',
      grip: 1.34, downforce: 0.95, type: 'hyper', L: 4.63, W: 2.04, H: 1.17, wheelR: 0.36, color: '#b3b8be',
      engine: '6.0 V12 битурбо' },
    { id: 'nevera', name: 'Rimac Nevera', cls: 'high', hp: 1914, vmax: 412, mass: 2150, drive: 'AWD',
      grip: 1.38, downforce: 0.90, type: 'hyper', L: 4.75, W: 1.99, H: 1.21, wheelR: 0.37, color: '#5d6773',
      engine: 'электро, 4 мотора' }
  ];

  var CAR_BY_ID = {};
  for (var i = 0; i < CAR_CATALOG.length; i++) CAR_BY_ID[CAR_CATALOG[i].id] = CAR_CATALOG[i];

  global.CAR_CLASSES = CAR_CLASSES;
  global.CAR_CATALOG = CAR_CATALOG;
  global.CAR_BY_ID = CAR_BY_ID;
})(typeof window !== 'undefined' ? window : globalThis);
