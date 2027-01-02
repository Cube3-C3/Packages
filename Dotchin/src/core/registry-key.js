
const functionIDs = new WeakMap();
let nextFunctionID = 0;
const registryKey = registry => JSON.stringify(registry, (_, value) => {
  if (typeof value !== 'function') return value;
  if (!functionIDs.has(value)) functionIDs.set(value, ++nextFunctionID);
  return `function:${functionIDs.get(value)}`;
});
