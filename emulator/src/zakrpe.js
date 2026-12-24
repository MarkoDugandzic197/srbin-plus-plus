/** Три исправке у microbit-clang-wasm, у његовом диску у меморији: „..“ у путањи није радило ништа,
    преименовање преко постојеће датотеке такође, а сваки упис је преписивао целу датотеку. Ради само са издањем из package.json. */
export function zakrpiClang(js) {
  const zamene = [
    ['    let entry = this;\n    let separatorAt = -1;', '    let entry = this;\n    const iznad = [];\n    let separatorAt = -1;'],
    ['      else if (segment === "..")\n        ;\n      else if (Object.hasOwn(files, segment))\n        entry = files[segment];',
      '      else if (segment === "..")\n        entry = iznad.pop() ?? entry;\n      else if (Object.hasOwn(files, segment)) {\n        iznad.push(entry);\n        entry = files[segment];\n      }'],
    ['    const newData = new Uint8Array(Math.max(this.file.data.length, offset + contents.length));\n    newData.set(this.file.data);\n    newData.subarray(offset).set(contents);\n    this.file.data = newData;',
      '    const f = this.file, kraj = Math.max(f.data.length, offset + contents.length);\n    if (f.mesto?.buffer !== f.data.buffer || f.mesto.length < kraj) {\n      const m = new Uint8Array(Math.max(kraj * 2, 65536));\n      m.set(f.data);\n      f.mesto = m;\n    }\n    f.data = f.mesto.subarray(0, kraj);\n    f.data.set(contents, offset);'],
    ['    this.entry.traverse(newPath, { create: oldEntry });', '    this.entry.traverse(newPath, { remove: true });\n    this.entry.traverse(newPath, { create: oldEntry });'],
  ];
  for (const [staro, novo] of zamene) {
    if (js.split(staro).length !== 2) throw new Error(`microbit-clang-wasm је промењен: нема „${staro.slice(0, 60)}“.`);
    js = js.replace(staro, () => novo);
  }
  return js;
}
