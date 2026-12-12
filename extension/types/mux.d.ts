declare module 'mux.js' {
  const muxjs: {
    mp4: {
      Transmuxer: new (opts?: Record<string, unknown>) => {
        on(ev: 'data', cb: (seg: { initSegment: Uint8Array; data: Uint8Array }) => void): void;
        on(ev: 'done', cb: () => void): void;
        push(data: Uint8Array): void;
        flush(): void;
      };
    };
  };
  export default muxjs;
}
