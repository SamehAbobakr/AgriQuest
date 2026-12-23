const sharp = require('sharp');
const fs = require('node:fs');
const out = 'artifacts/lab-concepts';
fs.mkdirSync(out, { recursive: true });
const defs = `<defs>
<linearGradient id="bg" x2="1" y2="1"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#eaf2f8"/></linearGradient>
<linearGradient id="blue" x2="1" y2="1"><stop stop-color="#82bde8"/><stop offset=".5" stop-color="#327eb7"/><stop offset="1" stop-color="#164f82"/></linearGradient>
<linearGradient id="glass" x2="1" y2="1"><stop stop-color="#e2f5ff" stop-opacity=".8"/><stop offset="1" stop-color="#80b9df" stop-opacity=".24"/></linearGradient>
<linearGradient id="soil" x2="0" y2="1"><stop stop-color="#a47b55"/><stop offset="1" stop-color="#624329"/></linearGradient>
<linearGradient id="wood" x2="1" y2="1"><stop stop-color="#d3ae82"/><stop offset="1" stop-color="#86603c"/></linearGradient>
<filter id="shadow" x="-40%" y="-40%" width="180%" height="200%"><feGaussianBlur stdDeviation="10"/></filter>
<pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#c7dce9" stroke-width=".8"/></pattern>
</defs>`;
const poly = (p, c, stroke='#ffffff', sw=1) => `<polygon points="${p}" fill="${c}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;
const line = (x,y,a,b,c,w=2) => `<path d="M${x} ${y}L${a} ${b}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
const txt = (x,y,s,size=16,col='#193b53',weight=500) => `<text x="${x}" y="${y}" font-family="Arial,sans-serif" font-size="${size}" font-weight="${weight}" fill="${col}">${s}</text>`;
const point = (x,y,z=0) => [430+(x-y)*.86, 315+(x+y)*.37-z];
const pts = a => a.map(v=>point(...v).join(',')).join(' ');
const face = (a,c,s='#d4e4ee') => poly(pts(a),c,s);
function box(x,y,z,w,d,h,colors=['url(#wood)','url(#soil)','#79583d']) {
  return face([[x,y,z+h],[x+w,y,z+h],[x+w,y+d,z+h],[x,y+d,z+h]],colors[0])+
    face([[x,y+d,z],[x+w,y+d,z],[x+w,y+d,z+h],[x,y+d,z+h]],colors[1])+
    face([[x+w,y,z],[x+w,y+d,z],[x+w,y+d,z+h],[x+w,y,z+h]],colors[2]);
}
function plant(x,y,z,scale=1) {
  const [a,b]=point(x,y,z);
  return `<g transform="translate(${a} ${b}) scale(${scale})">
  <path d="M0 0Q-2 -17 1 -32M0 -12Q-9 -22 -16 -25M0 -19Q10 -29 17 -31" fill="none" stroke="#55704d" stroke-width="2.4"/>
  <path d="M-1 -12Q-18 -10 -21 -28Q-8 -30 -1 -12M1 -19Q4 -36 22 -34Q20 -22 1 -19M0 -26Q-10 -32 -6 -42Q5 -38 0 -26" fill="#638965"/>
  <path d="M-1 -13Q-10 -24 -18 -26M2 -20Q11 -29 19 -32" stroke="#a6bd8b" fill="none" stroke-width="1.2"/>
  </g>`;
}
function platform() {
  return `<ellipse cx="433" cy="440" rx="265" ry="46" fill="#244767" opacity=".16" filter="url(#shadow)"/>`+
  box(-155,-130,-15,310,260,15,['#e7eff5','#b2c9d9','#8daabc']);
}
function greenhouse() {
  let s=platform();
  s+=box(-120,-90,0,230,165,13,['#dfc6a7','#a47b55','#79583d']);
  for(let r=0;r<3;r++) {
    const y=-75+r*48;
    s+=box(-105,y,13,195,32,8);
    for(let i=0;i<7;i++) s+=plant(-92+i*27,y+16,21,.85);
  }
  const edges=[[-125,-96,15], [112,-96,15],[112,85,15],[-125,85,15]];
  const top=edges.map(([x,y])=>[x,y,115]);
  s+=face([edges[0],edges[1],top[1],top[0]],'url(#glass)','#70a4c7');
  s+=face([edges[1],edges[2],top[2],top[1]],'url(#glass)','#70a4c7');
  const ridge1=[-125,-5,155], ridge2=[112,-5,155];
  s+=face([top[0],top[1],ridge2,ridge1],'url(#glass)','#5798c8');
  s+=face([ridge1,ridge2,top[2],top[3]],'url(#glass)','#5798c8');
  for(let i=0;i<=5;i++) {
    const x=-125+i*47.4;
    for(const [u,v] of [[[x,-96,15],[x,-96,115]],[[x,-96,115],[x,-5,155]],[[x,-5,155],[x,85,115]],[[x,85,115],[x,85,15]]]) {
      const a=point(...u),b=point(...v);s+=line(...a,...b,'#5284a7',2.8);
    }
  }
  return s;
}
function irrigation() {
  let s=platform();
  s+=box(-125,-100,0,250,195,32,['#bd9164','#8b623f','#69482e']);
  s+=face([[-118,-94,33],[118,-94,33],[118,88,33],[-118,88,33]],'url(#soil)','#b78b61');
  for(let r=0;r<4;r++){
    let y=-76+r*46;
    const a=point(-112,y,35),b=point(110,y,35);s+=line(...a,...b,'#78c4ef',5);
    for(let i=0;i<7;i++)s+=plant(-99+i*32,y,36,.95);
  }
  s+=box(128,-76,0,30,43,45,['#d2e8f6','#4b8ab8','#28648f']);
  const a=point(140,-55,46);s+=`<circle cx="${a[0]}" cy="${a[1]}" r="8" fill="#1c5c8c" stroke="#d4edff" stroke-width="2"/>`;
  return s;
}
function soilLab() {
  let s=platform();
  s+=box(-120,-95,0,225,170,13,['#f1e1cc','#b99570','#95734f']);
  for(let i=0;i<3;i++){
    const x=-105+i*67;
    s+=box(x,-72,13,51,115,15,['#c79e72','#986a43','#795335']);
    s+=box(x+3,-69,28,45,109,14,['#765337','#67462c','#553b29']);
    for(let j=0;j<3;j++)s+=plant(x+25,-51+j*34,42,1.1);
  }
  for(let i=0;i<3;i++){
    const [x,y]=point(-73+i*65,61,15);
    s+=`<g transform="translate(${x} ${y})"><ellipse cy="2" rx="13" ry="5" fill="#74543b" opacity=".25"/>
    <path d="M-10 -36V-5Q0 4 10 -5V-36" fill="url(#glass)" stroke="#5d9bc6" stroke-width="2"/>
    <path d="M-8 -17V-5Q0 1 8 -5V-17Z" fill="#459acd" opacity=".8"/>
    <ellipse cy="-36" rx="10" ry="4" fill="#d5ecfa" stroke="#5d9bc6" stroke-width="2"/></g>`;
  }
  return s;
}
const concepts=[
  {name:'01-greenhouse',title:'Greenhouse Explorer',sub:'Interactive greenhouse',art:greenhouse,metric:'Climate',value:'24°C',second:'Humidity',v2:'68%'},
  {name:'02-irrigation',title:'Irrigation Studio',sub:'Water distribution lab',art:irrigation,metric:'Flow rate',value:'12 L/min',second:'Pressure',v2:'2.4 bar'},
  {name:'03-soil',title:'Soil Analysis Lab',sub:'Soil and crop experiments',art:soilLab,metric:'Soil pH',value:'6.8',second:'Moisture',v2:'42%'}
];
async function main(){
  for(const c of concepts){
    let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="720" viewBox="0 0 1100 720">${defs}
    <rect width="1100" height="720" fill="#e8f0f6"/>
    <rect x="20" y="20" width="1060" height="680" rx="26" fill="url(#bg)" stroke="#c6d9e5"/>
    <rect x="42" y="42" width="1016" height="70" rx="14" fill="#ffffff" stroke="#d4e2ec"/>
    <rect x="60" y="55" width="44" height="44" rx="13" fill="url(#blue)"/>
    <path d="M76 65h13m-10 0v11l-8 13h23l-8-13V65m-12 16h15" fill="none" stroke="white" stroke-width="2.2" stroke-linejoin="round"/>
    ${txt(118,77,'AgriQuest',22,'#17476a',700)}${txt(118,96,'INTERACTIVE LABS',10,'#53758c',700)}
    <rect x="929" y="59" width="108" height="36" rx="18" fill="#e3f0f9"/>
    ${txt(950,82,'50 XP',15,'#24638f',700)}
    ${txt(50,157,c.title,30,'#173b55',700)}${txt(51,182,c.sub,15,'#52758b')}
    <rect x="42" y="200" width="738" height="352" rx="20" fill="#f5faff" stroke="#cbdfea"/>
    <rect x="43" y="201" width="736" height="350" rx="19" fill="url(#grid)" opacity=".55"/>
    <g transform="translate(60 158) scale(1 .75)">${c.art()}</g>
    <rect x="58" y="216" width="112" height="26" rx="13" fill="#fff" stroke="#c4dce9"/>
    <circle cx="72" cy="229" r="4" fill="#318bc4"/>${txt(83,234,'LIVE VIEW',10,'#29658f',700)}
    <rect x="796" y="200" width="262" height="352" rx="20" fill="#fff" stroke="#cbdfea"/>
    ${txt(817,233,'Lab dashboard',18,'#193b53',700)}
    <rect x="814" y="249" width="226" height="91" rx="13" fill="#edf6fd"/>
    ${txt(830,274,c.metric,14,'#52758b')}${txt(830,310,c.value,27,'#205e8c',700)}
    <rect x="814" y="351" width="226" height="83" rx="13" fill="#f5eee5"/>
    ${txt(830,375,c.second,14,'#77583c')}${txt(830,407,c.v2,25,'#68482c',700)}
    ${txt(817,466,'Activity',14,'#52758b',700)}
    <path d="M820 513l24-12 22 5 25-25 26 13 23-11 28 7 31-22 32 8" fill="none" stroke="#3985bd" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="42" y="570" width="1016" height="108" rx="18" fill="#fff" stroke="#cbdfea"/>
    ${txt(65,601,'Experiment controls',17,'#193b53',700)}
    <rect x="65" y="627" width="661" height="6" rx="3" fill="#dce8f1"/>
    <rect x="65" y="627" width="408" height="6" rx="3" fill="url(#blue)"/>
    <circle cx="473" cy="630" r="10" fill="#2879b2" stroke="white" stroke-width="3"/>
    <rect x="817" y="602" width="220" height="49" rx="13" fill="url(#blue)"/>
    ${txt(866,633,'Run experiment',16,'#fff',700)}
    </svg>`;
    fs.writeFileSync(`${out}/${c.name}.svg`,svg);
    await sharp(Buffer.from(svg),{density:192}).png().toFile(`${out}/${c.name}.png`);
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
