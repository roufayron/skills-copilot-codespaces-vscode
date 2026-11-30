import fs from 'fs';
// minimal: grep animation stack names from binary FBX
const b=fs.readFileSync(process.argv[2]); const s=b.toString('latin1');
const names=new Set(); const re=/AnimStack::([A-Za-z0-9_|. -]{2,40})/g; let m; while((m=re.exec(s))) names.add(m[1]);
console.log([...names]);
const re2=/([A-Za-z0-9_]+)\x00\x01AnimStack/g; while((m=re2.exec(s))) names.add(m[1]); console.log([...names].slice(0,40));
