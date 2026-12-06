// A .wasm or .ttf file that is imported becomes the address it is served from
declare module "*.wasm" {
  const url: string;
  export default url;
}
declare module "*.ttf" {
  const url: string;
  export default url;
}
