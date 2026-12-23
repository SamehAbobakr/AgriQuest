const sharp = require('sharp');
const fs = require('node:fs');
const dir = 'artifacts/hardware-concepts';
const rect=(x,y,w,h,r,c,stroke='none')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}" stroke="${stroke}"/>`;
const text=(x,y,t,size=18,c='#ecf4ff',weight=500)=>`<text x="${x}" y="${y}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${c}">${t}</text>`;
const img=(buf,x,y,w,h,r,id)=>`<defs><clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath></defs><image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" clip-path="url(#${id})" href="data:image/jpeg;base64,${buf.toString('base64')}"/>`;
const photo=(file,w,h,fit='cover',position='centre')=>sharp(`${dir}/${file}`).resize(w,h,{fit,position,background:'#101216'}).jpeg({quality:95}).toBuffer();
const shell=(body)=>`<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="900" viewBox="0 0 1440 900">
<defs><linearGradient id="accent" x2="1" y2="1"><stop stop-color="#55adff"/><stop offset="1" stop-color="#245eaa"/></linearGradient>
<linearGradient id="back" x2="1" y2="1"><stop stop-color="#161a20"/><stop offset="1" stop-color="#08090c"/></linearGradient>
<linearGradient id="fade" x2="0" y2="1"><stop stop-color="#090b0f" stop-opacity="0"/><stop offset="1" stop-color="#090b0f" stop-opacity=".92"/></linearGradient></defs>
${rect(0,0,1440,900,0,'url(#back)')}${body}</svg>`;
const top=()=>rect(24,20,1392,64,16,'#171a20','#303640')+
  rect(42,32,40,40,12,'url(#accent)')+
  `<path d="M53 44h18v17H53zM57 40v4m5-4v4m5-4v4m-10 17v4m5-4v4m5-4v4M49 49h4m-4 6h4m18-6h4m-4 6h4" fill="none" stroke="white" stroke-width="2"/>`+
  text(96,51,'AgriQuest',21,'#f1f6ff',700)+text(96,69,'HARDWARE LABS',10,'#85a8c8',700)+
  rect(1290,34,105,34,17,'#252c36','#3b495b')+text(1310,56,'50 XP',15,'#a7cfff',700);
const pin=(x,y,n)=>`<circle cx="${x}" cy="${y}" r="22" fill="#3193ff" opacity=".22"/><circle cx="${x}" cy="${y}" r="14" fill="#1d73d4" stroke="#b1ddff" stroke-width="2"/>${text(x-5,y+5,n,14,'white',700)}`;
async function main(){
  const flat=await photo('hardware-photo.jpg',870,580,'contain');
  let a=top()+text(36,130,'PC Hardware Workbench',32,'#f1f6ff',700)+text(37,156,'Interactive component identification',16,'#a0adbd');
  a+=rect(28,177,936,684,22,'#111419','#343b46');
  a+=img(flat,52,225,888,592,16,'flat');
  a+=rect(50,193,123,28,14,'#1b2939','#345573')+text(64,212,'●  LIVE VIEW',11,'#8cc7ff',700);
  a+=pin(486,503,'1')+pin(735,342,'2')+pin(255,674,'3');
  a+=rect(982,177,430,684,22,'#171a20','#343b46')+text(1006,216,'Component inspector',22,'#f1f6ff',700);
  a+=rect(1004,238,386,115,15,'#202c3b','#344b64')+text(1022,267,'SELECTED COMPONENT',11,'#86bfff',700)+text(1022,304,'Motherboard',26,'#e8f3ff',700)+text(1022,331,'Main system board',15,'#a6bbcf');
  for(const [i,t,d] of [[0,'Graphics card','GPU'],[1,'Memory module','RAM'],[2,'Cooling fan','Cooling']]){
    const y=373+i*91;a+=rect(1004,y,386,76,13,'#20242b','#343d48')+rect(1018,y+15,46,46,10,'#38291e','#705039')+text(1034,y+44,String(i+2),17,'#e1b48b',700)+text(1078,y+32,t,17,'#e9f1fb',700)+text(1078,y+55,d,13,'#9daabd');
  }
  a+=rect(1004,664,386,5,3,'#343e4b')+rect(1004,664,386*.25,5,3,'#4ca3ff')+text(1004,695,'1 of 4 identified',14,'#a5b5c7');
  a+=rect(1004,750,386,58,14,'url(#accent)')+text(1112,786,'Check answer',19,'white',700);
  await sharp(Buffer.from(shell(a))).png().toFile(`${dir}/01-workbench.png`);
  const hero=await photo('rog-board.jpg',1344,415,'cover','centre');
  const crops=await Promise.all([
    sharp(`${dir}/hardware-photo.jpg`).extract({left:555,top:305,width:425,height:520}).resize(420,185,{fit:'contain',background:'#111316'}).jpeg({quality:94}).toBuffer(),
    sharp(`${dir}/hardware-photo.jpg`).extract({left:945,top:45,width:485,height:500}).resize(420,185,{fit:'contain',background:'#111316'}).jpeg({quality:94}).toBuffer(),
    sharp(`${dir}/hardware-photo.jpg`).extract({left:180,top:570,width:380,height:350}).resize(420,185,{fit:'contain',background:'#111316'}).jpeg({quality:94}).toBuffer()
  ]);
  let b=top()+text(40,127,'Hardware Explorer',32,'#f1f6ff',700)+text(41,153,'Explore the physical parts of a PC',16,'#a0adbd');
  b+=img(hero,40,175,1360,420,20,'hero')+rect(40,425,1360,170,20,'url(#fade)');
  b+=text(70,515,'Inside the computer',30,'#fff',700)+text(71,548,'Select a component to explore its role',17,'#c3d5e6');
  b+=rect(1160,194,215,32,16,'#142436','#416788')+text(1175,215,'●  COMPONENT VIEW',12,'#a7d4ff',700);
  for(const [i,t,d] of [[0,'Motherboard','System connections'],[1,'Graphics card','Graphics processing'],[2,'Memory','Working memory']]){
    const x=40+i*458;b+=rect(x,614,442,250,17,'#191d23',i===0?'#438fe0':'#353d47')+img(crops[i],x+10,624,422,150,11,'crop'+i)+
      text(x+18,808,t,21,'#edf5ff',700)+text(x+18,837,d,14,'#a3b3c4')+
      rect(x+382,791,40,40,12,i===0?'#245fa4':'#3a2b20')+text(x+395,818,'›',24,i===0?'#fff':'#dfb087',700);
  }
  await sharp(Buffer.from(shell(b))).png().toFile(`${dir}/02-explorer.png`);
}
main().catch(e=>{console.error(e);process.exitCode=1});
