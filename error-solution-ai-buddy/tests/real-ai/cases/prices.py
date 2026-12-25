prices = {"apple": 3, "banana": 2}


def cost(fruit, amount):
    return prices[fruit] * amount


print(cost("Apple", 4))
