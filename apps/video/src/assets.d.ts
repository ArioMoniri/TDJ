/** files the bundler hands back as URLs (the store creative's bundled faces, the brand's lockups) */
declare module "*.woff2" {
  const url: string;
  export default url;
}
declare module "*.svg" {
  const url: string;
  export default url;
}
