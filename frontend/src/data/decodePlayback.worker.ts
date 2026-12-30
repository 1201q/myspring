import { decodePlayback, type DecodeRequest } from "./decodePlayback.ts";

self.onmessage = ({ data }: MessageEvent<DecodeRequest>) => {
  const result = decodePlayback(data);
  const buffers = [
    ...[result.open, result.close].flatMap(({ pos, month, cat, ids, temp, posId }) => [
      pos.buffer,
      month.buffer,
      cat.buffer,
      ids.buffer,
      ...(temp ? [temp.buffer] : []),
      ...(posId ? [posId.buffer] : []),
    ]),
    ...(result.samePosNext ? [result.samePosNext.buffer] : []),
  ];
  self.postMessage(result, { transfer: buffers });
};
// Ready: the sender keeps its buffer until this arrives, so a failed load can still decode there.
self.postMessage(null);
