// Plain texts bundled as strings by babel-plugin-inline-import (babel.config.js).
declare module '*.txt' {
  const text: string;
  export default text;
}

declare module '*/LICENSE' {
  const text: string;
  export default text;
}
