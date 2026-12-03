const cnchar = require('cnchar');
const radical = require('cnchar-radical');
cnchar.use(radical);

console.log(cnchar.radical('如'));
console.log(cnchar.stroke('如'));
console.log(cnchar.radical('你'));
console.log(cnchar.stroke('你'));
