interface Product {
  title: string;
  price: number;
}

const products: Product[] = [{ title: 'Pen', price: 2 }];

const pen = products.find(product => product.title === 'Pen');
console.log(pen.price * 3);
