import {readFileSync} from 'node:fs';
const baseline=readFileSync(new URL('./fixture-reviewed-baseline.jpg',import.meta.url));
export function fixtureJPEG(label='control'){
 const note=Buffer.from('Synthetic clothes sample '+String(label),'ascii');
 const comment=Buffer.alloc(4);
 comment[0]=0xff; comment[1]=0xfe; comment.writeUInt16BE(note.length+2,2);
 return Buffer.concat([baseline.subarray(0,2),comment,note,baseline.subarray(2)]);
}
