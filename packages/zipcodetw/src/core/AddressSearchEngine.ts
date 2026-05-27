export class AddressSearchEngineOptimized {
  private addresses: string[] = [];
  private index: Map<string, Uint16Array> = new Map();

  // Pre-allocated shared buffers to reduce GC during intersection
  private sharedBuffer1: Uint16Array = new Uint16Array(100000);
  private sharedBuffer2: Uint16Array = new Uint16Array(100000);
  private useShared1: boolean = true;

  constructor(content: string) {
    this.preprocess(content);
  }

  private preprocess(content: string) {
    this.addresses = content.split(/\r?\n/).filter((line) => line.length > 0);
    const tempIndex = new Map<string, number[]>();

    for (let id = 0; id < this.addresses.length; id++) {
      const addr = this.addresses[id];
      const uniqueChars = new Set(addr);
      for (const char of uniqueChars) {
        let list = tempIndex.get(char);
        if (!list) {
          list = [];
          tempIndex.set(char, list);
        }
        list.push(id);
      }
    }

    for (const [char, list] of tempIndex) {
      this.index.set(char, new Uint16Array(list));
    }
  }

  public search(query: string): Array<{ text: string; index: number }> {
    if (!query) return [];
    const lists: Uint16Array[] = [];
    for (const char of query) {
      const list = this.index.get(char);
      if (!list) return [];
      lists.push(list);
    }

    lists.sort((a, b) => a.length - b.length);
    let candidateIds = lists[0];

    for (let i = 1; i < lists.length; i++) {
      candidateIds = this.intersectSortedUint16(candidateIds, lists[i]);
      if (candidateIds.length === 0) return [];
    }

    const results: Array<{ text: string; index: number }> = [];
    for (let i = 0; i < candidateIds.length; i++) {
      const id = candidateIds[i];
      const addr = this.addresses[id];
      if (this.isSubsequence(addr, query)) {
        results.push({ text: addr, index: id });
      }
    }
    return results;
  }

  private binarySearch(arr: Uint16Array, target: number, low: number, high: number): number {
    let l = low,
      h = high;
    while (l <= h) {
      const mid = (l + h) >>> 1;
      const midVal = arr[mid];
      if (midVal < target) l = mid + 1;
      else if (midVal > target) h = mid - 1;
      else return mid;
    }
    return -(l + 1);
  }

  private intersectSortedUint16(arr1: Uint16Array, arr2: Uint16Array): Uint16Array {
    let a = arr1,
      b = arr2;
    if (a.length > b.length) {
      a = arr2;
      b = arr1;
    }

    const len1 = a.length,
      len2 = b.length;
    if (len1 === 0 || len2 === 0) return new Uint16Array(0);

    const temp = this.useShared1 ? this.sharedBuffer1 : this.sharedBuffer2;
    this.useShared1 = !this.useShared1;

    // Use two pointers if length difference is small
    if (len2 / len1 < 50) {
      let i = 0,
        j = 0,
        k = 0;
      while (i < len1 && j < len2) {
        const val1 = a[i],
          val2 = b[j];
        if (val1 < val2) i++;
        else if (val1 > val2) j++;
        else {
          temp[k++] = val1;
          i++;
          j++;
        }
      }
      return temp.subarray(0, k);
    }

    // Use binary search (galloping) if length difference is large
    let k = 0;
    let lastMatchedJ = 0;

    for (let i = 0; i < len1; i++) {
      const target = a[i];
      const idx = this.binarySearch(b, target, lastMatchedJ, len2 - 1);
      if (idx >= 0) {
        temp[k++] = target;
        lastMatchedJ = idx + 1;
      } else {
        lastMatchedJ = -(idx + 1);
      }
      if (lastMatchedJ >= len2) break;
    }
    return temp.subarray(0, k);
  }

  private isSubsequence(text: string, query: string): boolean {
    let textIdx = 0,
      queryIdx = 0;
    const queryLen = query.length;
    while (queryIdx < queryLen) {
      const foundIdx = text.indexOf(query[queryIdx], textIdx);
      if (foundIdx === -1) return false;
      textIdx = foundIdx + 1;
      queryIdx++;
    }
    return true;
  }
}
