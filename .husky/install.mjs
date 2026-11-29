if (process.env.CI === "true" || process.env.NODE_ENV === "production" || process.env.HUSKY === "0") {
  process.exit(0);
}

const { default: install } = await import("husky");
process.stdout.write(install());
