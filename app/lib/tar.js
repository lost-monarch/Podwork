// Makes a plain tar file, without the extra files that macOS's own tar adds.
module.exports = function tar(files) {
  const parts = [];
  for (const [name, text] of files) {
    const body = Buffer.from(text), h = Buffer.alloc(512);
    if (Buffer.byteLength(name) > 99) throw new Error('The file name is too long.');
    h.write(name, 0); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(body.length.toString(8).padStart(11, '0') + '\0', 124); h.write('00000000000\0', 136);
    h.write('        ', 148); h.write('0', 156); h.write('ustar\0' + '00', 257);
    h.write(h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0') + '\0 ', 148);
    parts.push(h, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  return Buffer.concat([...parts, Buffer.alloc(1024)]);
};
