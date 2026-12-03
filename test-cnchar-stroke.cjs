const cnchar = require('cnchar');
const stroke = require('cnchar-stroke');
cnchar.use(stroke);
console.log(cnchar.stroke('你', 'shape'));
console.log(cnchar.stroke('如', 'shape'));
