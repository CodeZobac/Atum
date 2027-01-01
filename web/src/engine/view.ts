export const stride = 10;
export class SegmentView {
  private current?: Float32Array;
  revisions = 0;
  invalidate() {
    this.current = undefined;
  }
  read(
    memory: WebAssembly.Memory,
    ptr: number,
    active: number,
    capacity: number,
  ) {
    const buffer = memory.buffer;
    if (
      ![ptr, active, capacity].every(Number.isSafeInteger) ||
      ptr <= 0 ||
      ptr % 4 !== 0 ||
      capacity <= 0 ||
      capacity > 128000 ||
      active < 0 ||
      active % stride !== 0 ||
      active > capacity * stride ||
      ptr + capacity * stride * 4 > buffer.byteLength
    )
      throw Error("Invalid segment metadata");
    const size = capacity * stride;
    if (
      !this.current ||
      this.current.buffer !== buffer ||
      this.current.byteOffset !== ptr ||
      this.current.length !== size
    ) {
      this.current = new Float32Array(buffer, ptr, size);
      this.revisions++;
    }
    return { view: this.current, count: active / stride };
  }
}
