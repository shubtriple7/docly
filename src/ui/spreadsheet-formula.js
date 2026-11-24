const numberToken = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const cellToken = /^\$?([a-z])\$?([1-9]\d*)$/i;
const tokenPattern = /\s*(?:(\$?[a-z]\$?[1-9]\d*)|((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)|("(?:[^"]|"")*")|(<=|>=|<>|!=|==|[=<>+\-*/^%()]))/iy;

export function coordinate(value) {
  const match = cellToken.exec(value.trim());
  return match && match[1].toUpperCase() + match[2];
}

export function numeric(value) {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && numberToken.test(value.trim()) ? Number(value) : null;
}

export function evaluateExpression(expression, getCell) {
  if (expression.length > 2048) throw new Error('#VALUE!');
  const tokens = [];
  tokenPattern.lastIndex = 0;
  while (tokenPattern.lastIndex < expression.length) {
    const match = tokenPattern.exec(expression);
    if (!match) throw new Error(/[a-z]/i.test(expression) ? '#NAME?' : '#VALUE!');
    tokens.push(match[1] || match[2] || match[3] || match[4]);
  }
  let i = 0;
  const precedence = { '=': 1, '==': 1, '<>': 1, '!=': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '+': 2, '-': 2, '*': 3, '/': 3, '^': 4 };
  const asNumber = (value) => {
    if (value === '' || value == null) return 0;
    const n = numeric(value);
    if (n === null) throw new Error('#VALUE!');
    return n;
  };
  const binary = (operator, lhs, rhs) => {
    const a = numeric(lhs) ?? String(lhs).toLowerCase();
    const b = numeric(rhs) ?? String(rhs).toLowerCase();
    if (operator === '=' || operator === '==') return a === b;
    if (operator === '<>' || operator === '!=') return a !== b;
    if (operator === '<') return a < b;
    if (operator === '>') return a > b;
    if (operator === '<=') return a <= b;
    if (operator === '>=') return a >= b;
    const x = asNumber(lhs);
    const y = asNumber(rhs);
    if (operator === '+') return x + y;
    if (operator === '-') return x - y;
    if (operator === '*') return x * y;
    if (operator === '^') return x ** y;
    if (y === 0) throw new Error('#DIV/0!');
    return x / y;
  };

  function parse(minimum = 1) {
    const token = tokens[i++];
    let value;
    if (token === '+' || token === '-') {
      value = (token === '-' ? -1 : 1) * asNumber(parse(5));
    } else if (token === '(') {
      value = parse();
      if (tokens[i++] !== ')') throw new Error('#VALUE!');
    } else if (token && token.startsWith('"')) {
      value = token.slice(1, -1).replaceAll('""', '"');
    } else if (token && coordinate(token)) {
      value = getCell(coordinate(token));
    } else if (token && numberToken.test(token)) {
      value = Number(token);
    } else {
      throw new Error('#VALUE!');
    }
    while (tokens[i] === '%') {
      i++;
      value = asNumber(value) / 100;
    }
    while ((precedence[tokens[i]] || 0) >= minimum) {
      const operator = tokens[i++];
      value = binary(operator, value, parse(precedence[operator] + 1));
    }
    return value;
  }
  const value = parse();
  if (i !== tokens.length) throw new Error('#VALUE!');
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('#NUM!');
  return value;
}
