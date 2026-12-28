import ts from "typescript";

/** Type check TypeScript code, and return the errors */
export function getTypeErrors(code: string): string[] {
  const fileName = "generated.ts";
  const options: ts.CompilerOptions = { noEmit: true, strict: true, target: ts.ScriptTarget.ESNext, types: [] };
  const host = ts.createCompilerHost(options);
  const { getSourceFile } = host;
  host.getSourceFile = (name, ...args) =>
    name === fileName ? ts.createSourceFile(name, code, ts.ScriptTarget.ESNext) : getSourceFile(name, ...args);
  return ts
    .getPreEmitDiagnostics(ts.createProgram([fileName], options, host))
    .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, "\n"));
}
