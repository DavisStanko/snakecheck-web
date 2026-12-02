export function scenarioTitle(name: string) {
  return name.replace(/^test_/, "").replace(/_/g, " ");
}
