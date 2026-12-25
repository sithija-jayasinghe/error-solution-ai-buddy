def apply_discount(price, percent):
    discounted = price - price * percent / 100


total = apply_discount(200, 10)
print(total + 5)
