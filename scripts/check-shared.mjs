import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
async function files(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const result = await Promise.all(
    entries
      .filter(
        (entry) =>
          !["node_modules", "dist", ".expo", ".turbo", "build", "out", "coverage"].includes(
            entry.name,
          ),
      )
      .map((entry) =>
        entry.isDirectory() ? files(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
      ),
  );
  return result.flat().filter((file) => /\.[cm]?[jt]sx?$/.test(file));
}
function declarations(statement) {
  if (ts.isVariableStatement(statement))
    return statement.declarationList.declarations
      .filter((node) => ts.isIdentifier(node.name))
      .map((node) => node.name.text);
  return statement.name && ts.isIdentifier(statement.name) ? [statement.name.text] : [];
}
const exported = new Set();
for (const file of await files(path.join(root, "packages"))) {
  if (/\.test\./.test(file)) continue;
  const source = ts.createSourceFile(
    file,
    await readFile(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  for (const statement of source.statements) {
    if (statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
      for (const name of declarations(statement)) exported.add(name);
    }
  }
}
const failures = [];
// Existing main-branch web scaffold uses a different decimal presentation model.
// Keep this exact baseline visible until a reviewed @pos/domain adapter replaces
// it. Do not exempt new files, names, or transport schema duplication.
const legacyTypeNames = new Map([
  ["apps/web/src/utils/taxCalculator.ts", new Set(["SupplyType", "InvoiceTotals"])],
]);
const sourceDirectories = ["apps", "packages", "scripts"];
const sourceFiles = (
  await Promise.all(sourceDirectories.map((dir) => files(path.join(root, dir))))
).flat();
for (const file of sourceFiles) {
  const relative = path.relative(root, file);
  const source = ts.createSourceFile(
    file,
    await readFile(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const imports = new Map();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue;
    const specifier = statement.moduleSpecifier.text;
    const line = source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1;
    if (imports.has(specifier)) {
      failures.push(
        `${relative}:${line}: duplicate import from '${specifier}' (first imported on line ${imports.get(specifier)}). Combine bindings into one declaration, using inline type modifiers as needed.`,
      );
    } else {
      imports.set(specifier, line);
    }
  }
  if (!relative.includes(`${path.sep}src${path.sep}`) || /\.test\./.test(file)) continue;
  const app = relative.startsWith(`apps${path.sep}`) ? relative.split(path.sep)[1] : null;
  if (app && /\.schema\.tsx?$/.test(file))
    failures.push(
      `${relative}: transport schemas belong in @pos/contracts (server storage/environment schemas must use explicit local names).`,
    );
  const portable = relative.startsWith(`packages${path.sep}`);
  for (const statement of source.statements) {
    if (app)
      for (const name of declarations(statement)) {
        if (exported.has(name)) {
          if (legacyTypeNames.get(relative.split(path.sep).join("/"))?.has(name)) {
            console.warn(
              `${relative}: known legacy '${name}' requires a future domain-adapter migration (see docs/shared-code.md).`,
            );
          } else
            failures.push(
              `${relative}: '${name}' already exists in packages; import it instead of declaring a local copy.`,
            );
        }
      }
    if (
      !(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) ||
      !statement.moduleSpecifier ||
      !ts.isStringLiteral(statement.moduleSpecifier)
    )
      continue;
    const specifier = statement.moduleSpecifier.text;
    const resolved = specifier.startsWith(".") ? path.resolve(path.dirname(file), specifier) : null;
    if (resolved?.startsWith(path.join(root, "apps") + path.sep)) {
      const targetApp = path.relative(path.join(root, "apps"), resolved).split(path.sep)[0];
      if (portable || targetApp !== app)
        failures.push(
          `${relative}: shared consumers cannot import another app's implementation (${specifier}).`,
        );
    }
    if (
      portable &&
      /^(node:|express(?:\/|$)|pg(?:\/|$)|drizzle-orm(?:\/|$)|jose(?:\/|$)|expo-|react-native)/.test(
        specifier,
      )
    ) {
      failures.push(
        `${relative}: platform/server import '${specifier}' is not allowed in portable packages.`,
      );
    }
  }
  function visit(node) {
    if (
      portable &&
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "process"
    ) {
      failures.push(
        `${relative}: portable packages cannot read process/environment configuration; inject it through an adapter.`,
      );
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
if (failures.length) {
  console.error([...new Set(failures)].join("\n"));
  process.exitCode = 1;
} else
  console.log(
    "Shared-code boundaries, canonical declarations, and duplicate import checks passed.",
  );
