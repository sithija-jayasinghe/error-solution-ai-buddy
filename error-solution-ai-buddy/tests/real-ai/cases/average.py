def average(numbers):
    total = 0
    for number in numbers:
        total += number
    return total / len(numbers)


marks = [55, 80, 61]
passed = [mark for mark in marks if mark > 100]
print(average(passed))
