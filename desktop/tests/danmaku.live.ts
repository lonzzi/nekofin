// Exercise the same scheduler, text layout and Composition transforms during
// the packaged local-file playback test, without contacting a comment server.
export const sampleComments = {
  comments: Array.from({ length: 18 }, (_, id) => ({
    id,
    timeInSeconds: 0.25 + id * 0.08,
    text: `NekoFin 弹幕 ${id + 1}`,
    colorHex: '#ffffff',
    mode: 1,
    user: '',
  })),
};
