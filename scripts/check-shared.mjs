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
const nativeDialog = "packages/ui/src/components/DialogSurface.tsx";
const manualPopoverOwners = new Set([
  "packages/ui/src/components/PopoverPanel.tsx",
  "packages/ui/src/components/Toaster.tsx", // Notifications use their own top-layer lifecycle.
  "packages/ui/src/workspace/settings/invoice/InvoiceAssetSelect.tsx", // Existing settings-owned consumer.
]);
const migratedTableClasses = new Set([
  "cash-bank-table-wrap",
  "expense-table-wrap",
  "staff-table-region",
]);

function jsxString(node, name) {
  const attribute = node.attributes.properties.find(
    (prop) => ts.isJsxAttribute(prop) && ts.isIdentifier(prop.name) && prop.name.text === name,
  );
  const value = attribute?.initializer;
  if (value && ts.isStringLiteral(value)) return value.text;
  if (
    value &&
    ts.isJsxExpression(value) &&
    value.expression &&
    ts.isStringLiteralLike(value.expression)
  )
    return value.expression.text;
  return undefined;
}

function sharedUIIssue(node, relative) {
  if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) return;
  const tag = node.tagName.getText();
  if (relative !== nativeDialog && tag === "dialog")
    return "Use the shared Modal or Drawer instead of a native dialog.";
  if (!manualPopoverOwners.has(relative) && jsxString(node, "popover") === "manual")
    return "Use the shared PopoverPanel for manual workspace popovers.";
  if (
    tag === "button" &&
    /^packages\/ui\/src\/workspace\/(cash-bank|expenses|staff)\//.test(relative)
  )
    return "Use the shared Button or IconButton in this migrated workspace.";
  if (
    tag === "div" &&
    jsxString(node, "className")
      ?.split(/\s+/)
      .some((name) => migratedTableClasses.has(name))
  )
    return "Use the shared TableRegion for this workspace table container.";
}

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
  const uiPath = relative.split(path.sep).join("/");
  const webUI = /^(packages\/ui|apps\/(web|desktop))\/src\//.test(uiPath);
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
    if (webUI) {
      const issue = sharedUIIssue(node, uiPath);
      if (issue) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        failures.push(`${relative}:${line}: ${issue}`);
      }
    }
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
