declare module "virtual:embedded" {
  export const compiler: string;
  export const fonts: string[];
  export const packages: Record<string, string>;
}

declare module "virtual:worker" {
  const source: string;
  export default source;
}

declare module "*.typ" {
  const source: string;
  export default source;
}
