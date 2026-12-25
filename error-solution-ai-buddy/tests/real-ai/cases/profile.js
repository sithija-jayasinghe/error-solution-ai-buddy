const users = [
  { name: 'Asha', email: 'asha@example.com' },
  { name: 'Ben', email: 'ben@example.com' },
];

function findUser(name) {
  return users.find(user => user.name === name);
}

const user = findUser('asha');
console.log(user.email);
