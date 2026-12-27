/**
 * Runs once when the server starts, before it accepts requests.
 *
 * Works around a memory leak in Node + React (found 2026-12-24, when the live site hung after a deploy). React ends
 * every render with controller.abort(new Error(...)). Until somebody reads its .stack, V8 keeps the error's raw stack
 * frames, including `this` of the setImmediate callback it was created in. Node links each Immediate to the next one,
 * and each holds its request's context. So one long-lived reference to any request kept every later request in memory:
 * about 0.6 MB per rendered page, until the process spent all its time on garbage collection near the heap limit.
 * Reading .stack turns the frames into a string and lets go of the Immediate, which breaks the chain.
 */
export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const proto = AbortController.prototype;
  const abort = proto.abort;
  proto.abort = function (reason?: unknown) {
    if (reason instanceof Error) void reason.stack;
    return abort.call(this, reason);
  };
}
