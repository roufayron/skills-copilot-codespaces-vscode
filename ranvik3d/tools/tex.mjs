import sharp from 'sharp'; import fs from 'fs'; import path from 'path';
const [src,out,sheet]=process.argv.slice(2);
const files=[]; for(const d of fs.readdirSync(src)){const dd=path.join(src,d,'1k'); if(!fs.existsSync(dd))continue; for(const f of fs.readdirSync(dd)) files.push([d,path.join(dd,f),f]);}
const tiles=[];
for(const [d,p,f] of files){ const m=f.match(/_(diff|nor_gl|arm)_1k/)[1]; const o=path.join(out,`${d}_${m}.webp`);
  await sharp(p).resize(1024,1024).webp({quality: m==='diff'?82:90}).toFile(o);
  if(m==='diff') tiles.push({d, buf: await sharp(p).resize(256,256).toBuffer()});}
const cols=6, rows=Math.ceil(tiles.length/cols);
const comp=[]; for(let i=0;i<tiles.length;i++){ const x=(i%cols)*256,y=Math.floor(i/cols)*280;
  comp.push({input:tiles[i].buf,left:x,top:y});
  comp.push({input:Buffer.from(`<svg width="256" height="24"><rect width="256" height="24" fill="black"/><text x="4" y="17" font-size="15" fill="white">${tiles[i].d}</text></svg>`),left:x,top:y+256});}
await sharp({create:{width:cols*256,height:rows*280,channels:3,background:'#222'}}).composite(comp).jpeg({quality:80}).toFile(sheet);
console.log(files.length,'maps');
