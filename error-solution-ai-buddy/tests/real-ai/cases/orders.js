async function loadOrders() {
  return [{ id: 1, total: 20 }, { id: 2, total: 35 }];
}

async function main() {
  const orders = loadOrders();
  const totals = orders.map(order => order.total);
  console.log(totals);
}

main();
