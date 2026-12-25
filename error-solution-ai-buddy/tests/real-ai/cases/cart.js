function calculateTotal(items) {
  return items.reduce((sum, item) => sum + item.price, 0);
}

const items = [{ price: 5 }, { price: 7 }];
console.log(calcualteTotal(items));
