const saved = { theme: '{"dark":true}' };

function readSetting(name) {
  return JSON.parse(saved[name]);
}

console.log(readSetting('theme'));
console.log(readSetting('language'));
