import { decodePlayback, type DecodeRequest } from "./decodePlayback.ts";

self.onmessage = ({ data }: MessageEvent<DecodeRequest>) => {
  const result = decodePlayback(data);
  const buffers = [result.open, result.close].flatMap(({ pos, month, cat, ids, temp }) => [
    pos.buffer, month.buffer, cat.buffer, ids.buffer, ...(temp ? [temp.buffer] : []),
  ]);
  self.postMessage(result, { transfer: buffers });
};
