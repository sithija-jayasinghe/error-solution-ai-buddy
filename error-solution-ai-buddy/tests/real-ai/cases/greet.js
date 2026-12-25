function greet(user) {
  if (user.isAdmin) {
    const title = 'Admin';
  }
  return `Hello ${title} ${user.name}`;
}

console.log(greet({ name: 'Mia', isAdmin: true }));
