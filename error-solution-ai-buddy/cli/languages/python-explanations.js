/**
 * Python - built-in explanations, used when no AI is available
 *
 * Error type -> text found in the message -> explanation. 'default' is used
 * when nothing else matches. An explanation can be a function of the error.
 */

// Packages whose install name differs from the import name
const PIP_NAMES = {
  cv2: 'opencv-python',
  sklearn: 'scikit-learn',
  skimage: 'scikit-image',
  PIL: 'pillow',
  yaml: 'pyyaml',
  bs4: 'beautifulsoup4',
  dotenv: 'python-dotenv',
  dateutil: 'python-dateutil',
  jwt: 'PyJWT',
  serial: 'pyserial',
  psycopg2: 'psycopg2-binary',
  MySQLdb: 'mysqlclient',
  Crypto: 'pycryptodome',
  fitz: 'pymupdf',
  docx: 'python-docx',
  pptx: 'python-pptx',
};

const missingModule = ({ errorMessage }) => {
  const module = errorMessage?.match(/No module named '?([\w.]+)/)?.[1] ?? 'the_module';
  const top = module.split('.')[0];
  const name = PIP_NAMES[top] ?? top;
  return {
    what: `Python cannot find a module called "${module}".`,
    why: 'The package is not installed in the Python environment you are running, or the name is misspelled.',
    fix: name === top
      ? 'Install the package with the same Python that runs your code. If it is your own file, check its name and folder.'
      : `Install it with the same Python that runs your code. The package is called "${name}", not "${top}".`,
    example: `python3 -m pip install ${name}

# Using a virtual environment? Activate it first:
source .venv/bin/activate`,
  };
};

const indentation = {
  what: 'The spaces at the start of a line do not match the code around it.',
  why: 'Python uses indentation to group code, so extra, missing or mixed tabs and spaces are errors.',
  fix: 'Indent every line of a block by the same amount. Use 4 spaces and no tabs.',
  example: `if ready:
    start()   # 4 spaces
    log()     # same 4 spaces`,
};

export const pythonExplanations = {
  ModuleNotFoundError: { default: missingModule },
  ImportError: {
    'circular import': {
      what: 'Two of your files import each other.',
      why: 'The second file asks for a name before the first file has finished loading.',
      fix: 'Move the shared code to a third file, or import inside the function that needs it.',
      example: `# Instead of a top-level import:
def handler():
    from app.models import User
    return User()`,
    },
    default: {
      what: 'The module was found, but the name you asked for is not in it.',
      why: 'The name is misspelled, was moved or removed in this version, or your own file has the same name as the package.',
      fix: 'Check the spelling and the installed version, and make sure no file of yours is named like the package.',
      example: `# See which file Python really loaded:
import requests
print(requests.__file__)`,
    },
  },
  NameError: {
    default: {
      what: 'You are using a name that Python does not know.',
      why: 'It was never defined, is spelled differently, is defined later, or the import is missing.',
      fix: 'Check the spelling (upper and lower case matter) and define or import it before this line.',
      example: `import math          # without this: NameError: name 'math' is not defined
print(math.pi)`,
    },
  },
  UnboundLocalError: {
    default: {
      what: 'You used a variable inside a function before giving it a value there.',
      why: 'Assigning to a name anywhere in a function makes it local to that function, even if a global has the same name.',
      fix: 'Pass the value in and return the new one, or declare it with "global" or "nonlocal".',
      example: `def add_one(count):
    count += 1
    return count`,
    },
  },
  TypeError: {
    "'NoneType'": {
      what: 'You tried to use None as if it were a real value.',
      why: 'A function returned None (often a missing "return"), or a lookup found nothing.',
      fix: 'Find where the value comes from and handle the None case before using it.',
      example: `user = find_user(user_id)
if user is None:
    raise ValueError(f"No user {user_id}")
print(user["name"])`,
    },
    'positional argument': {
      what: 'The function was called with the wrong number of arguments.',
      why: 'An argument is missing or extra. For methods, "self" may be missing in the definition.',
      fix: 'Compare the call with the function definition.',
      example: `class Cart:
    def add(self, item):   # "self" comes first
        ...`,
    },
    'not callable': {
      what: 'You put () after something that is not a function.',
      why: 'A variable may have replaced a function of the same name, or you meant [] instead of ().',
      fix: 'Rename the variable, or use square brackets to read an item.',
      example: `list = [1, 2]     # hides the built-in list()
list("ab")        # TypeError: 'list' object is not callable`,
    },
    'not subscriptable': {
      what: 'You used [ ] on something that does not hold items.',
      why: 'The value is not the list or dictionary you expected.',
      fix: 'Print the type of the value to see what you really have.',
      example: 'print(type(value), value)',
    },
    default: {
      what: 'An operation was used on a value of the wrong type.',
      why: 'Python does not convert types for you, for example when joining text and a number.',
      fix: 'Convert the value first, or check why it has this type.',
      example: `age = 30
print("Age: " + str(age))
print(f"Age: {age}")   # simpler`,
    },
  },
  AttributeError: {
    "'NoneType'": {
      what: 'You tried to use an attribute or method of None.',
      why: 'A function returned None, or a search such as re.match() found nothing.',
      fix: 'Check for None before using the result.',
      example: `match = re.match(r"\\d+", text)
if match:
    print(match.group())`,
    },
    default: {
      what: 'This object does not have the attribute or method you asked for.',
      why: 'The name is misspelled, or the object is a different type than you expected.',
      fix: 'Check the type and what it offers.',
      example: `print(type(value))
print(dir(value))`,
    },
  },
  KeyError: {
    default: {
      what: 'The dictionary does not have the key you asked for.',
      why: 'The key is misspelled, has a different type (1 and "1" differ), or was never added.',
      fix: 'Use .get() when the key may be missing, or check the available keys.',
      example: `name = user.get("name", "unknown")
print(user.keys())`,
    },
  },
  IndexError: {
    default: {
      what: 'You asked for a position that the list does not have.',
      why: 'Positions start at 0, so the last one is len(list) - 1. The list may also be empty.',
      fix: 'Check the length first, or loop over the items directly.',
      example: `for item in items:      # no index needed
    print(item)

first = items[0] if items else None`,
    },
  },
  ValueError: {
    'invalid literal for int': {
      what: 'The text you tried to turn into a number is not a whole number.',
      why: 'It is empty, has letters or a decimal point, or includes other characters.',
      fix: 'Check the text first, or handle the error.',
      example: `try:
    age = int(text)
except ValueError:
    print(f"{text!r} is not a whole number")`,
    },
    unpack: {
      what: 'The number of values does not match the number of variables.',
      why: 'The right side has more or fewer items than the names on the left.',
      fix: 'Match the counts, or collect the rest with *.',
      example: `first, *rest = [1, 2, 3]
for key, value in data.items():   # .items() gives pairs
    ...`,
    },
    default: {
      what: 'The value has the right type but is not acceptable here.',
      why: 'A function received something outside what it supports.',
      fix: 'Print the value just before this line and compare it with what the function expects.',
      example: 'print(repr(value))',
    },
  },
  ZeroDivisionError: {
    default: {
      what: 'You divided by zero.',
      why: 'The number below the line is 0, often because a list or total is empty.',
      fix: 'Check for zero before dividing.',
      example: 'average = total / count if count else 0',
    },
  },
  FileNotFoundError: {
    default: {
      what: 'Python cannot find the file or folder.',
      why: 'The path is wrong, or it is relative to a different folder than you think. Relative paths start where you run the command.',
      fix: 'Check the path and the current folder, or build the path from your script.',
      example: `from pathlib import Path
path = Path(__file__).parent / "data.csv"`,
    },
  },
  PermissionError: {
    default: {
      what: 'You are not allowed to use this file, folder or port.',
      why: 'It belongs to another user, is open in another program, or is a port below 1024.',
      fix: 'Check the owner and permissions, or use another location or port. Avoid sudo with pip.',
      example: 'ls -l path/to/file',
    },
  },
  IndentationError: { default: indentation },
  TabError: { default: indentation },
  SyntaxError: {
    default: {
      what: 'Python cannot understand how this line is written.',
      why: 'Often a missing colon, bracket or quote. The real mistake can be on the line before.',
      fix: 'Look at the ^ marker, then check that line and the one above it.',
      example: `if ready:          # colon needed
    print("go")    # brackets needed in Python 3`,
    },
  },
  JSONDecodeError: {
    default: {
      what: 'The text you tried to read is not valid JSON.',
      why: '"Expecting value: line 1 column 1" usually means it is empty or an HTML error page.',
      fix: 'Print the start of the text before parsing, and check the response status.',
      example: `print(response.status_code, response.text[:200])
data = response.json()`,
    },
  },
  UnicodeDecodeError: {
    default: {
      what: 'The file is not in the text encoding Python expected.',
      why: 'It was saved in another encoding, or it is not a text file.',
      fix: 'Name the encoding when opening it, or use "rb" for images and other binary files.',
      example: 'open("data.csv", encoding="utf-8-sig")   # or "cp1252"',
    },
  },
  RecursionError: {
    default: {
      what: 'A function called itself too many times.',
      why: 'The condition that should stop it is missing or never becomes true.',
      fix: 'Add a stopping condition, and make sure each call gets closer to it.',
      example: `def countdown(n):
    if n <= 0:      # stop here
        return
    countdown(n - 1)`,
    },
  },
  ConnectionRefusedError: {
    default: {
      what: 'Nothing is listening at the address you tried to connect to.',
      why: 'The server or database is not running, or the host or port is wrong.',
      fix: 'Start the service, then check the host and port.',
      example: 'lsof -i :5432   # is anything using this port?',
    },
  },
  AssertionError: {
    default: {
      what: 'A check in the code or in a test was not true.',
      why: 'The real value is different from the expected one.',
      fix: 'Compare the two values, then decide whether the code or the expectation is wrong.',
      example: 'assert total == 3, f"expected 3, got {total}"',
    },
  },
};
