// The e2e suite's list of tests. Each file in e2e/tests/ calls test() when e2e/run.mjs imports it, so the
// tests run in the order the files are imported, then the order they're written in each file.

export const tests = [];
export const test = (name, fn) => tests.push({ name, fn });
