const stock = { pens: 4, books: 9 };

function describeStock(item) {
  const amount = stock[item];
  return `${item}: ${amount.toFixed(0)}`;
}

console.log(describeStock('pens'));
console.log(describeStock('book'));
